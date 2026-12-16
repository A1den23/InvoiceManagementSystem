import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { extractPdfText, parseInvoiceText } from "@/lib/parse-invoice";
import { findDuplicate } from "@/lib/invoices";
import { MAX_FILE_BYTES } from "@/lib/constants";

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "未登录" }, { status: 401 });
  }
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "缺少文件" }, { status: 400 });
  }
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: "文件超过 4MB" }, { status: 413 });
  }
  if (file.type !== "application/pdf") {
    return NextResponse.json({ fields: {}, message: "仅支持从 PDF 自动识别，请手动填写" });
  }
  try {
    const text = await extractPdfText(new Uint8Array(await file.arrayBuffer()));
    const fields = parseInvoiceText(text);
    const duplicateId = fields.invoice_number
      ? await findDuplicate(fields.invoice_code ?? "", fields.invoice_number)
      : null;
    return NextResponse.json({ fields, duplicateId });
  } catch (e) {
    console.error("parse failed", e);
    return NextResponse.json({ fields: {}, message: "PDF 解析失败，请手动填写" });
  }
}
