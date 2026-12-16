"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { checkPassword, endSession, requireAuth, startSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { findDuplicate } from "@/lib/invoices";
import { amountsFromPdfs, storedPdfs } from "@/lib/amount-lock";
import { ACCEPTED_MIME, INVOICE_TYPES, LAST_PERSON_COOKIE, MAX_FILE_BYTES, isStatus } from "@/lib/constants";
import { todayCN } from "@/lib/format";

export type FormState = { error?: string; duplicateId?: number } | undefined;

// ---------- 登录 ----------

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  if (!process.env.APP_PASSWORD) {
    return { error: "服务器未配置 APP_PASSWORD 环境变量" };
  }
  if (!checkPassword(password)) {
    await new Promise((r) => setTimeout(r, 800));
    return { error: "密码错误" };
  }
  await startSession();
  const next = String(formData.get("next") ?? "/");
  redirect(next.startsWith("/") && !next.startsWith("//") ? next : "/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}

// ---------- 发票 ----------

function str(fd: FormData, key: string, max = 200): string {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}

function money(fd: FormData, key: string): string | null {
  const raw = str(fd, key).replace(/[,，¥￥\s]/g, "");
  if (raw === "") return "0.00";
  const n = Number(raw);
  if (!Number.isFinite(n) || Math.abs(n) >= 1e12) return null;
  return n.toFixed(2);
}

type InvoiceInput = {
  invoice_type: string;
  invoice_code: string;
  invoice_number: string;
  issue_date: string;
  seller_name: string;
  seller_tax_id: string;
  buyer_name: string;
  buyer_tax_id: string;
  item_name: string;
  amount: string;
  tax_amount: string;
  total_amount: string;
  tax_rate: string;
  category: string;
  person: string;
  status: string;
  reimbursed_at: string | null;
  notes: string;
};

function readInvoice(fd: FormData): { data?: InvoiceInput; error?: string } {
  const invoice_number = str(fd, "invoice_number", 40);
  const issue_date = str(fd, "issue_date", 10);
  if (!invoice_number) return { error: "请填写发票号码" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issue_date)) return { error: "请填写正确的开票日期" };

  const amount = money(fd, "amount");
  const tax_amount = money(fd, "tax_amount");
  let total_amount = money(fd, "total_amount");
  if (amount === null || tax_amount === null || total_amount === null) {
    return { error: "金额格式不正确" };
  }
  if (Number(total_amount) === 0 && (Number(amount) !== 0 || Number(tax_amount) !== 0)) {
    total_amount = (Number(amount) + Number(tax_amount)).toFixed(2);
  }

  const status = str(fd, "status");
  const invoice_type = str(fd, "invoice_type");
  const reimbursed = str(fd, "reimbursed_at", 10);

  return {
    data: {
      invoice_type: (INVOICE_TYPES as readonly string[]).includes(invoice_type) ? invoice_type : "其他",
      invoice_code: str(fd, "invoice_code", 20),
      invoice_number,
      issue_date,
      seller_name: str(fd, "seller_name"),
      seller_tax_id: str(fd, "seller_tax_id", 30).toUpperCase(),
      buyer_name: str(fd, "buyer_name"),
      buyer_tax_id: str(fd, "buyer_tax_id", 30).toUpperCase(),
      item_name: str(fd, "item_name"),
      amount,
      tax_amount,
      total_amount,
      tax_rate: str(fd, "tax_rate", 20),
      category: str(fd, "category", 30) || "其他",
      person: str(fd, "person", 30),
      status: isStatus(status) ? status : "pending",
      reimbursed_at:
        status === "reimbursed"
          ? /^\d{4}-\d{2}-\d{2}$/.test(reimbursed) ? reimbursed : todayCN()
          : null,
      notes: str(fd, "notes", 2000),
    },
  };
}

async function readFiles(fd: FormData) {
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) return { error: `文件「${f.name}」超过 4MB` };
    if (!ACCEPTED_MIME.includes(f.type)) return { error: `不支持的文件类型：${f.name}` };
  }
  const out = await Promise.all(
    files.map(async (f) => ({
      filename: f.name.slice(0, 200),
      mime_type: f.type,
      size: f.size,
      data: Buffer.from(await f.arrayBuffer()),
    })),
  );
  return { files: out };
}

function isUniqueViolation(e: unknown) {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "23505";
}

export async function saveInvoice(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireAuth();
  const idRaw = str(fd, "id");
  const id = idRaw ? Number(idRaw) : null;

  const { data, error } = readInvoice(fd);
  if (!data) return { error };
  const fileResult = await readFiles(fd);
  if (fileResult.error) return { error: fileResult.error };

  const dup = await findDuplicate(data.invoice_code, data.invoice_number, id ?? undefined);
  if (dup) return { error: "该发票（发票代码 + 号码）已存在", duplicateId: dup };

  const sql = await db();

  // 金额以发票 PDF 为准：已有的 PDF 附件优先，其次本次上传的 PDF。
  // 通过交叉核对的金额覆盖表单提交的值，确保导入后无法手动修改。
  const fromPdf = await amountsFromPdfs([
    ...(id ? await storedPdfs(sql, id) : []),
    ...(fileResult.files ?? []).filter((f) => f.mime_type === "application/pdf").map((f) => f.data),
  ]);
  if (fromPdf) Object.assign(data, fromPdf.locked);
  let savedId: number;
  try {
    savedId = await sql.begin(async (tx) => {
      let invoiceId: number;
      if (id) {
        const rows = await tx`
          UPDATE invoices SET ${tx(data)}, updated_at = now()
          WHERE id = ${id} RETURNING id`;
        if (!rows.length) throw new Error("NOT_FOUND");
        invoiceId = rows[0].id;
      } else {
        const [row] = await tx`INSERT INTO invoices ${tx(data)} RETURNING id`;
        invoiceId = row.id;
      }
      for (const f of fileResult.files ?? []) {
        await tx`INSERT INTO attachments ${tx({ ...f, invoice_id: invoiceId })}`;
      }
      return invoiceId;
    });
  } catch (e) {
    if (isUniqueViolation(e)) return { error: "该发票（发票代码 + 号码）已存在" };
    if (e instanceof Error && e.message === "NOT_FOUND") return { error: "发票不存在" };
    throw e;
  }

  (await cookies()).set(LAST_PERSON_COOKIE, encodeURIComponent(data.person), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  redirect(`/invoices/${savedId}`);
}

export async function deleteInvoice(fd: FormData) {
  await requireAuth();
  const id = Number(fd.get("id"));
  if (Number.isInteger(id)) {
    const sql = await db();
    await sql`DELETE FROM invoices WHERE id = ${id}`;
  }
  revalidatePath("/", "layout");
  redirect("/invoices");
}

export async function setInvoiceStatus(fd: FormData) {
  await requireAuth();
  const id = Number(fd.get("id"));
  const status = String(fd.get("status"));
  if (!Number.isInteger(id) || !isStatus(status)) return;
  const sql = await db();
  await sql`
    UPDATE invoices SET status = ${status},
      reimbursed_at = ${status === "reimbursed" ? todayCN() : null},
      updated_at = now()
    WHERE id = ${id}`;
  revalidatePath("/", "layout");
}

export async function bulkAction(fd: FormData) {
  await requireAuth();
  const ids = fd
    .getAll("ids")
    .map(Number)
    .filter((n) => Number.isInteger(n));
  const action = String(fd.get("action"));
  if (!ids.length) return;
  const sql = await db();
  if (action === "delete") {
    await sql`DELETE FROM invoices WHERE id IN ${sql(ids)}`;
  } else if (action === "person") {
    // value 为空表示清除报销人
    const person = str(fd, "value", 30);
    await sql`UPDATE invoices SET person = ${person}, updated_at = now() WHERE id IN ${sql(ids)}`;
  } else if (action === "category") {
    const category = str(fd, "value", 30);
    if (category) {
      await sql`UPDATE invoices SET category = ${category}, updated_at = now() WHERE id IN ${sql(ids)}`;
    }
  } else if (isStatus(action)) {
    await sql`
      UPDATE invoices SET status = ${action},
        reimbursed_at = ${action === "reimbursed" ? todayCN() : null},
        updated_at = now()
      WHERE id IN ${sql(ids)}`;
  }
  revalidatePath("/", "layout");
}

export async function deleteAttachment(fd: FormData) {
  await requireAuth();
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id)) return;
  const sql = await db();
  await sql`DELETE FROM attachments WHERE id = ${id}`;
  revalidatePath("/", "layout");
}
