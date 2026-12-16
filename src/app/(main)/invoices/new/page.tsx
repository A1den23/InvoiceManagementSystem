import type { Metadata } from "next";
import { InvoiceForm } from "@/components/invoice-form";
import { categoryOptions } from "@/lib/invoices";
import { todayCN } from "@/lib/format";

export const metadata: Metadata = { title: "录入发票" };

export default async function NewInvoicePage() {
  const categories = await categoryOptions();
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-5 text-2xl font-semibold tracking-tight">录入发票</h1>
      <InvoiceForm
        categories={categories}
        initial={{
          invoice_type: "数电发票（普通发票）",
          invoice_code: "",
          invoice_number: "",
          issue_date: todayCN(),
          seller_name: "",
          seller_tax_id: "",
          buyer_name: "",
          buyer_tax_id: "",
          item_name: "",
          amount: "",
          tax_amount: "",
          total_amount: "",
          tax_rate: "",
          category: "其他",
          status: "pending",
          reimbursed_at: todayCN(),
          notes: "",
        }}
      />
    </div>
  );
}
