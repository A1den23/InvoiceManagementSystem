import type { Metadata } from "next";
import Link from "next/link";
import { NO_PERSON, PAGE_SIZE, categoryOptions, listInvoices, monthCounts, parseFilters, personOptions } from "@/lib/invoices";
import { CATEGORIES, INVOICE_TYPES, STATUSES } from "@/lib/constants";
import { formatMoney, todayCN } from "@/lib/format";
import { ScrollActiveIntoView } from "@/components/scroll-active-into-view";
import { InvoiceTable } from "@/components/invoice-table";

export const metadata: Metadata = { title: "发票" };

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const page = Math.max(1, Number(sp.page) || 1);

  // 月份快速筛选：展示的年份取开始日期所在年，否则为今年
  const today = todayCN();
  const thisYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));
  const stripYear = filters.from ? Number(filters.from.slice(0, 4)) : thisYear;
  const monthRange = (y: number, m: number) => ({
    from: `${y}-${String(m).padStart(2, "0")}-01`,
    to: `${y}-${String(m).padStart(2, "0")}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`,
  });
  const yearRange = (y: number) => ({ from: `${y}-01-01`, to: `${y}-12-31` });
  const dateHref = (range?: { from: string; to: string }) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v && k !== "from" && k !== "to") q.set(k, v);
    if (range) {
      q.set("from", range.from);
      q.set("to", range.to);
    }
    const s = q.toString();
    return s ? `/invoices?${s}` : "/invoices";
  };
  const isRange = (r: { from: string; to: string }) => filters.from === r.from && filters.to === r.to;
  const activeMonth = Array.from({ length: 12 }, (_, i) => i + 1).find((m) => isRange(monthRange(stripYear, m)));
  const activeYear = isRange(yearRange(stripYear));
  const noDate = !filters.from && !filters.to;

  const [{ rows, count, total, tax, allIds }, usedCategories, counts, people] = await Promise.all([
    listInvoices(filters, page),
    categoryOptions(),
    monthCounts(filters, stripYear),
    personOptions(),
  ]);
  const personHref = (person?: string) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v && k !== "person") q.set(k, v);
    if (person) q.set("person", person);
    const s = q.toString();
    return s ? `/invoices?${s}` : "/invoices";
  };
  const personChip = (active: boolean, muted = false) =>
    `shrink-0 rounded-md px-2.5 py-1 ${active ? "bg-ink text-white" : muted ? "text-stone-400 hover:bg-stone-100" : "text-stone-600 hover:bg-stone-100"}`;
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

      <nav id="list-month-picker" aria-label="按月份筛选" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ScrollActiveIntoView selector="#list-month-picker" dep={`${filters.from}-${filters.to}`} />
        <div className="flex w-max items-center gap-1 rounded-lg border border-stone-200 bg-white p-1 text-sm">
          <Link href={dateHref()} aria-current={noDate ? "page" : undefined} className={`num relative shrink-0 rounded-md px-2.5 py-1 ${noDate ? "bg-ink text-white" : "text-stone-600 hover:bg-stone-100"}`}>
            全部
          </Link>
          <span className="mx-1 h-5 w-px bg-stone-200" aria-hidden />
          <Link href={dateHref(yearRange(stripYear - 1))} aria-label={`${stripYear - 1} 年`} className="rounded-md px-1.5 py-1 text-stone-400 hover:bg-stone-100 hover:text-ink">‹</Link>
          <Link href={dateHref(yearRange(stripYear))} aria-current={activeYear ? "page" : undefined} className={`num relative shrink-0 rounded-md px-2.5 py-1 ${activeYear ? "bg-ink text-white" : "text-stone-600 hover:bg-stone-100"}`}>
            {stripYear}全年
          </Link>
          <Link href={dateHref(yearRange(stripYear + 1))} aria-label={`${stripYear + 1} 年`} className="rounded-md px-1.5 py-1 text-stone-400 hover:bg-stone-100 hover:text-ink">›</Link>
          <span className="mx-1 h-5 w-px bg-stone-200" aria-hidden />
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
            const active = m === activeMonth;
            const n = counts.get(m) ?? 0;
            const future = stripYear > thisYear || (stripYear === thisYear && m > currentMonth);
            return (
              <Link
                key={m}
                href={dateHref(monthRange(stripYear, m))}
                aria-current={active ? "page" : undefined}
                title={`${stripYear} 年 ${m} 月：${n} 张`}
                className={`num relative shrink-0 rounded-md px-2.5 py-1 ${
                  active ? "bg-ink text-white" : future && !n ? "text-stone-300 hover:bg-stone-100" : "text-stone-600 hover:bg-stone-100"
                }`}
              >
                {m}月
                {n > 0 && !active && (
                  <span className="absolute right-1 top-1 size-1 rounded-full bg-[var(--color-chart)]" aria-hidden />
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      {people.length > 0 && (
        <nav id="list-person-picker" aria-label="按报销人筛选" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ScrollActiveIntoView selector="#list-person-picker" dep={filters.person} />
          <div className="flex w-max items-center gap-1 rounded-lg border border-stone-200 bg-white p-1 text-sm">
            <span className="px-2 text-xs text-stone-400">报销人</span>
            <Link href={personHref()} aria-current={!filters.person ? "page" : undefined} className={personChip(!filters.person)}>
              全部
            </Link>
            {people.map((p) => (
              <Link key={p} href={personHref(p)} aria-current={filters.person === p ? "page" : undefined} className={personChip(filters.person === p)}>
                {p}
              </Link>
            ))}
            <Link
              href={personHref(NO_PERSON)}
              aria-current={filters.person === NO_PERSON ? "page" : undefined}
              className={personChip(filters.person === NO_PERSON, true)}
            >
              未指定
            </Link>
          </div>
        </nav>
      )}

      <form className="card grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-6" action="/invoices">
        {filters.person && <input type="hidden" name="person" value={filters.person} />}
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

      <InvoiceTable rows={rows} allIds={allIds} categories={categories} people={people} />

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
