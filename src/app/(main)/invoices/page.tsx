import type { Metadata } from "next";
import Link from "next/link";
import { PAGE_SIZE, categoryOptions, listInvoices, parseFilters } from "@/lib/invoices";
import { CATEGORIES, INVOICE_TYPES, STATUSES } from "@/lib/constants";
import { formatMoney } from "@/lib/format";
import { InvoiceTable } from "@/components/invoice-table";

export const metadata: Metadata = { title: "发票" };

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const page = Math.max(1, Number(sp.page) || 1);
  const [{ rows, count, total, tax }, usedCategories] = await Promise.all([
    listInvoices(filters, page),
    categoryOptions(),
  ]);
  const categories = Array.from(new Set([...CATEGORIES, ...usedCategories]));
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) qs.set(k, v);
  const pageHref = (p: number) => {
    const q = new URLSearchParams(qs);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/invoices?${s}` : "/invoices";
  };
  const hasFilters = qs.toString() !== "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">发票</h1>
          <p className="num mt-1 text-sm text-stone-500">
            共 {count} 张 · 价税合计 ¥{formatMoney(total)} · 税额 ¥{formatMoney(tax)}
          </p>
        </div>
        <a href={`/api/export${qs.size ? `?${qs}` : ""}`} className="btn-secondary">
          导出 CSV
        </a>
      </div>

      <form className="card grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6" action="/invoices">
        <div className="col-span-2 sm:col-span-3 lg:col-span-2">
          <label className="label" htmlFor="q">关键词</label>
          <input id="q" name="q" defaultValue={filters.q} placeholder="号码 / 销售方 / 项目 / 备注" className="input" />
        </div>
        <div>
          <label className="label" htmlFor="status">状态</label>
          <select id="status" name="status" defaultValue={filters.status ?? ""} className="input">
            <option value="">全部</option>
            {Object.entries(STATUSES).map(([k, s]) => (
              <option key={k} value={k}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="category">分类</label>
          <select id="category" name="category" defaultValue={filters.category ?? ""} className="input">
            <option value="">全部</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="from">开票日期从</label>
          <input id="from" name="from" type="date" defaultValue={filters.from} className="input" />
        </div>
        <div>
          <label className="label" htmlFor="to">至</label>
          <input id="to" name="to" type="date" defaultValue={filters.to} className="input" />
        </div>
        <div className="col-span-2 sm:col-span-2 lg:col-span-2">
          <label className="label" htmlFor="type">发票类型</label>
          <select id="type" name="type" defaultValue={filters.type ?? ""} className="input">
            <option value="">全部</option>
            {INVOICE_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <div className="col-span-2 flex items-end gap-2 sm:col-span-1 lg:col-span-4 lg:justify-end">
          {hasFilters && (
            <Link href="/invoices" className="btn-secondary">清除</Link>
          )}
          <button type="submit" className="btn-primary">筛选</button>
        </div>
      </form>

      <InvoiceTable rows={rows} />

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-2 text-sm">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className="btn-secondary py-1.5">上一页</Link>
          ) : (
            <span className="btn-secondary pointer-events-none py-1.5 opacity-40">上一页</span>
          )}
          <span className="num px-2 text-stone-500">{page} / {pages}</span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className="btn-secondary py-1.5">下一页</Link>
          ) : (
            <span className="btn-secondary pointer-events-none py-1.5 opacity-40">下一页</span>
          )}
        </nav>
      )}
    </div>
  );
}
