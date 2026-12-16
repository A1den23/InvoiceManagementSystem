import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getInvoice } from "@/lib/invoices";
import { STATUSES } from "@/lib/constants";
import { formatMoney } from "@/lib/format";
import { AttachmentViewer } from "@/components/attachment-viewer";
import { StatusBadge } from "@/components/status-badge";
import { ConfirmButton } from "@/components/confirm-button";
import { deleteInvoice, setInvoiceStatus } from "@/app/actions";

export const metadata: Metadata = { title: "发票详情" };

export default async function InvoiceDetailPage({ params }: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  const n = Number(id);
  const data = Number.isInteger(n) ? await getInvoice(n) : null;
  if (!data) notFound();
  const { invoice: i, attachments } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link href="/invoices" className="text-sm text-stone-500 hover:text-ink">← 发票列表</Link>
          <h1 className="mt-2 truncate text-2xl font-semibold tracking-tight">{i.seller_name || "（未填写销售方）"}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-stone-500">
            <StatusBadge status={i.status} />
            {i.person && (
              <span className="rounded-full bg-stone-200/70 px-2 py-0.5 text-xs font-medium text-stone-700">{i.person}</span>
            )}
            <span>{i.invoice_type}</span>
            <span>·</span>
            <span>{i.category}</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href={`/invoices/${i.id}/edit`} className="btn-secondary">编辑</Link>
          <form action={deleteInvoice}>
            <input type="hidden" name="id" value={i.id} />
            <ConfirmButton message="确定删除这张发票？附件会一并删除，且无法恢复。" className="btn-danger">删除</ConfirmButton>
          </form>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-5 lg:col-span-2">
          <section className="card p-5">
            <div className="text-xs text-stone-500">价税合计</div>
            <div className="num mt-1 text-3xl font-semibold tracking-tight">¥{formatMoney(i.total_amount)}</div>
            <dl className="num mt-4 grid grid-cols-3 gap-3 border-t border-stone-100 pt-4 text-sm">
              <div><dt className="text-xs text-stone-500">金额</dt><dd className="mt-0.5">¥{formatMoney(i.amount)}</dd></div>
              <div><dt className="text-xs text-stone-500">税率</dt><dd className="mt-0.5">{i.tax_rate || "—"}</dd></div>
              <div><dt className="text-xs text-stone-500">税额</dt><dd className="mt-0.5">¥{formatMoney(i.tax_amount)}</dd></div>
            </dl>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 text-sm font-medium">报销状态</h2>
            <div className="flex flex-wrap gap-2">
              {Object.entries(STATUSES).map(([k, s]) => (
                <form key={k} action={setInvoiceStatus}>
                  <input type="hidden" name="id" value={i.id} />
                  <input type="hidden" name="status" value={k} />
                  <button
                    type="submit"
                    disabled={i.status === k}
                    className={`rounded-full px-3 py-1 text-xs ring-1 ring-inset transition ${
                      i.status === k ? `${s.className} font-medium` : "text-stone-600 ring-stone-200 hover:bg-stone-50"
                    }`}
                  >
                    {s.label}
                  </button>
                </form>
              ))}
            </div>
            {i.status === "reimbursed" && i.reimbursed_at && (
              <p className="num mt-3 text-xs text-stone-500">报销日期：{i.reimbursed_at}</p>
            )}
          </section>

          <section className="card p-5">
            <dl className="space-y-3 text-sm">
              <Row label="报销人" value={i.person} />
              <Row label="开票日期" value={i.issue_date} mono />
              <Row label="发票号码" value={i.invoice_number} mono />
              {i.invoice_code && <Row label="发票代码" value={i.invoice_code} mono />}
              <Row label="项目名称" value={i.item_name} />
              <Row label="销售方" value={i.seller_name} />
              <Row label="销售方税号" value={i.seller_tax_id} mono />
              <Row label="购买方" value={i.buyer_name} />
              <Row label="购买方税号" value={i.buyer_tax_id} mono />
              {i.notes && <Row label="备注" value={i.notes} />}
            </dl>
          </section>
        </div>

        <section className="card self-start overflow-hidden lg:col-span-3">
          <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3">
            <h2 className="text-sm font-medium">附件 {attachments.length > 0 && <span className="text-stone-400">({attachments.length})</span>}</h2>
            <Link href={`/invoices/${i.id}/edit`} className="text-xs text-stone-500 hover:text-ink">上传附件</Link>
          </div>
          {attachments.length === 0 ? (
            <Link
              href={`/invoices/${i.id}/edit`}
              className="m-5 flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-stone-200 py-16 text-sm text-stone-400 transition hover:border-stone-300 hover:text-stone-600"
            >
              暂无附件，点击上传
            </Link>
          ) : (
            <AttachmentViewer
              attachments={attachments.map(({ id, filename, mime_type, size }) => ({ id, filename, mime_type, size }))}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid grid-cols-[6rem_1fr] gap-2">
      <dt className="text-stone-500">{label}</dt>
      <dd className={`break-all ${mono ? "num font-mono text-[13px]" : ""}`}>{value || "—"}</dd>
    </div>
  );
}
