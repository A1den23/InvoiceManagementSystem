import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceForm } from "@/components/invoice-form";
import { categoryOptions, personOptions, getInvoice } from "@/lib/invoices";
import { todayCN } from "@/lib/format";
import { db } from "@/lib/db";
import { amountsFromPdfs, storedPdfs } from "@/lib/amount-lock";
import { AMOUNT_KEYS, type LockedAmounts } from "@/lib/constants";

export const metadata: Metadata = { title: "编辑发票" };

export default async function EditInvoicePage({ params }: PageProps<"/invoices/[id]/edit">) {
  const { id } = await params;
  const n = Number(id);
  const [data, categories, people] = await Promise.all([
    Number.isInteger(n) ? getInvoice(n) : null,
    categoryOptions(),
    personOptions(),
  ]);
  if (!data) notFound();
  const { invoice: i, attachments } = data;
  // 有可识别的发票 PDF 时，通过核对的金额以 PDF 为准并锁定
  const fromPdf = await amountsFromPdfs(await storedPdfs(await db(), i.id));
  const locked = fromPdf && Object.keys(fromPdf.locked).length ? fromPdf.locked : undefined;
  // 已保存的值与 PDF 不一致（如以前手动改过）时提示，并按 PDF 更正
  const previous: LockedAmounts = {};
  for (const k of AMOUNT_KEYS) {
    const pdf = locked?.[k];
    if (pdf === undefined) continue;
    const same = k === "tax_rate" ? pdf === i.tax_rate : Number(pdf) === Number(i[k]);
    if (!same) previous[k] = i[k];
  }
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-5 text-2xl font-semibold tracking-tight">编辑发票</h1>
      <InvoiceForm
        categories={categories}
        people={people}
        existingAttachments={attachments.length}
        locked={locked}
        previousAmounts={previous}
        unverifiedAmounts={fromPdf?.unverified}
        initial={{
          id: i.id,
          invoice_type: i.invoice_type,
          invoice_code: i.invoice_code,
          invoice_number: i.invoice_number,
          issue_date: i.issue_date,
          seller_name: i.seller_name,
          seller_tax_id: i.seller_tax_id,
          buyer_name: i.buyer_name,
          buyer_tax_id: i.buyer_tax_id,
          item_name: i.item_name,
          amount: i.amount,
          tax_amount: i.tax_amount,
          total_amount: i.total_amount,
          tax_rate: i.tax_rate,
          category: i.category,
          person: i.person,
          status: i.status,
          reimbursed_at: i.reimbursed_at ?? todayCN(),
          notes: i.notes,
          ...locked,
        }}
      />
    </div>
  );
}
