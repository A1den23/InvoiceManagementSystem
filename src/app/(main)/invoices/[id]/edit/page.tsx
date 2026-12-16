import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceForm } from "@/components/invoice-form";
import { categoryOptions, personOptions, getInvoice } from "@/lib/invoices";
import { todayCN } from "@/lib/format";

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
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-5 text-2xl font-semibold tracking-tight">编辑发票</h1>
      <InvoiceForm
        categories={categories}
        people={people}
        existingAttachments={attachments.length}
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
        }}
      />
    </div>
  );
}
