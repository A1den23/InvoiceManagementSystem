import Link from "next/link";
import { NO_PERSON, getDashboard, periodRange } from "@/lib/invoices";
import { formatMoney, todayCN } from "@/lib/format";
import { MonthlyChart } from "@/components/monthly-chart";
import { StatusBadge } from "@/components/status-badge";
import { ScrollActiveIntoView } from "@/components/scroll-active-into-view";

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const today = todayCN();
  const thisYear = Number(today.slice(0, 4));
  const y = Number(sp.year);
  const year = Number.isInteger(y) && y > 1990 && y < 2200 ? y : thisYear;
  const m = Number(sp.month);
  const month = Number.isInteger(m) && m >= 1 && m <= 12 ? m : undefined;
  const currentMonth = Number(today.slice(5, 7));
  const person = typeof sp.person === "string" && sp.person.trim() ? sp.person.trim() : undefined;

  const d = await getDashboard(year, month, person);
  const named = d.people.filter((p) => p.person);
  const unassigned = d.people.find((p) => !p.person);
  const maxPending = Math.max(1, ...d.people.map((p) => Number(p.pending_total)));
  const personLabel = person === NO_PERSON ? "未指定报销人" : person;
  // 跳转到发票列表时带上当前选中的报销人
  const pq = person ? `&person=${encodeURIComponent(person)}` : "";
  const years = Array.from(new Set([thisYear, year, ...d.years])).sort((a, b) => b - a);
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const m = d.monthly.find((x) => x.month === i + 1);
    return { month: i + 1, total: Number(m?.total ?? 0), count: m?.count ?? 0 };
  });
  const periodTotal = Number(d.periodSum.total);
  const maxCat = Math.max(1, ...d.categories.map((c) => Number(c.total)));
  const thisMonth = year === thisYear ? monthly[currentMonth - 1] : null;
  const periodLabel = month ? `${year} 年 ${month} 月` : `${year} 年`;
  const range = periodRange(year, month);
  // 列表页的日期筛选是闭区间，结束日取该期间最后一天
  const lastDay = new Date(Date.parse(range.to + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);
  const listRange = `from=${range.from}&to=${lastDay}`;
  const href = (yy: number, mm?: number, pp: string | undefined = person) => {
    const q = new URLSearchParams();
    if (yy !== thisYear) q.set("year", String(yy));
    if (mm) q.set("month", String(mm));
    if (pp) q.set("person", pp);
    const qs = q.toString();
    return qs ? `/?${qs}` : "/";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">概览</h1>
          <p className="mt-1 text-sm text-stone-500">
            按开票日期统计{personLabel && <> · <span className="font-medium text-ink">{personLabel}</span></>}
          </p>
        </div>
        <div className="flex gap-1 rounded-lg border border-stone-200 bg-white p-1 text-sm">
          {years.slice(0, 5).map((yy) => (
            <Link
              key={yy}
              href={href(yy, month)}
              className={`num rounded-md px-2.5 py-1 ${yy === year ? "bg-ink text-white" : "text-stone-600 hover:bg-stone-100"}`}
            >
              {yy}
            </Link>
          ))}
        </div>
      </div>

      <nav id="month-picker" aria-label="选择月份" className="relative -mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ScrollActiveIntoView selector="#month-picker" dep={`${year}-${month}`} />
        <div className="flex w-max gap-1 rounded-lg border border-stone-200 bg-white p-1 text-sm">
          <Link
            href={href(year)}
            aria-current={!month ? "page" : undefined}
            className={`rounded-md px-3 py-1 ${!month ? "bg-ink text-white" : "text-stone-600 hover:bg-stone-100"}`}
          >
            全年
          </Link>
          {monthly.map(({ month: mm, count }) => {
            const future = year > thisYear || (year === thisYear && mm > currentMonth);
            const active = mm === month;
            return (
              <Link
                key={mm}
                href={href(year, mm)}
                aria-current={active ? "page" : undefined}
                title={`${mm} 月：${count} 张`}
                className={`num relative rounded-md px-2.5 py-1 ${
                  active ? "bg-ink text-white" : future ? "text-stone-300 hover:bg-stone-100" : "text-stone-600 hover:bg-stone-100"
                }`}
              >
                {mm}月
                {count > 0 && !active && (
                  <span className="absolute right-1 top-1 size-1 rounded-full bg-[var(--color-chart)]" aria-hidden />
                )}
              </Link>
            );
          })}
        </div>
      </nav>

      {named.length > 0 && (
        <nav id="person-picker" aria-label="选择报销人" className="-mx-4 -mt-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <ScrollActiveIntoView selector="#person-picker" dep={person} />
          <div className="flex w-max items-center gap-1 rounded-lg border border-stone-200 bg-white p-1 text-sm">
            <span className="px-2 text-xs text-stone-400">报销人</span>
            {[{ key: undefined, label: "全部" }, ...named.map((p) => ({ key: p.person, label: p.person })), ...(unassigned ? [{ key: NO_PERSON, label: "未指定" }] : [])].map(
              ({ key, label }) => {
                const active = person === key;
                return (
                  <Link
                    key={label}
                    href={href(year, month, key)}
                    aria-current={active ? "page" : undefined}
                    className={`shrink-0 rounded-md px-2.5 py-1 ${
                      active ? "bg-ink text-white" : key === NO_PERSON ? "text-stone-400 hover:bg-stone-100" : "text-stone-600 hover:bg-stone-100"
                    }`}
                  >
                    {label}
                  </Link>
                );
              },
            )}
          </div>
        </nav>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`${periodLabel}合计`} value={`¥${formatMoney(periodTotal)}`} sub={`${d.periodSum.count} 张发票`} />
        <Stat label={`${periodLabel}税额`} value={`¥${formatMoney(d.periodSum.tax)}`} sub="可抵扣参考" />
        <Stat
          label="待报销"
          value={`¥${formatMoney(d.outstanding.pending_total)}`}
          sub={`${d.outstanding.pending_count} 张未报销`}
          href={`/invoices?status=pending${pq}`}
          accent
        />
        <Stat
          label={`${periodLabel}已报销`}
          value={`¥${formatMoney(d.periodSum.reimbursed_total)}`}
          sub={`${d.periodSum.reimbursed_count} 张已报销`}
          href={`/invoices?status=reimbursed&${listRange}${pq}`}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-3">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-medium">月度金额</h2>
            {month ? (
              <Link href={href(year)} className="text-xs text-stone-500 hover:text-ink">查看全年</Link>
            ) : thisMonth ? (
              <span className="num text-xs text-stone-500">本月 ¥{formatMoney(thisMonth.total)}</span>
            ) : null}
          </div>
          <MonthlyChart data={monthly} year={year} selected={month} defaultYear={thisYear} person={person} />
        </section>

        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-4 font-medium">分类占比{month && <span className="ml-2 text-xs font-normal text-stone-400">{month} 月</span>}</h2>
          {d.categories.length === 0 ? (
            <p className="py-10 text-center text-sm text-stone-400">暂无数据</p>
          ) : (
            <ul className="space-y-3">
              {d.categories.map((c) => {
                const total = Number(c.total);
                return (
                  <li key={c.category}>
                    <Link
                      href={`/invoices?category=${encodeURIComponent(c.category)}&${listRange}${pq}`}
                      className="group block"
                      title={`${c.category}：${c.count} 张，¥${formatMoney(total)}`}
                    >
                      <div className="mb-1 flex items-baseline justify-between text-sm">
                        <span className="group-hover:underline">{c.category}</span>
                        <span className="num text-stone-600">
                          ¥{formatMoney(total)}
                          <span className="ml-2 inline-block w-11 text-right text-xs text-stone-400">
                            {periodTotal > 0 ? ((total / periodTotal) * 100).toFixed(1) : "0.0"}%
                          </span>
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-stone-100">
                        <div
                          className="h-2 rounded-full"
                          style={{ width: `${Math.max(1, (total / maxCat) * 100)}%`, background: "var(--color-chart)" }}
                        />
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {named.length > 0 && (
        <section className="card p-5">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-medium">待报销 · 按人员</h2>
            <span className="text-xs text-stone-400">全部未报销发票</span>
          </div>
          <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {[...named, ...(unassigned ? [unassigned] : [])].map((p) => {
              const key = p.person || NO_PERSON;
              const total = Number(p.pending_total);
              const active = person === key;
              return (
                <li key={key}>
                  <Link
                    href={`/invoices?status=pending&person=${encodeURIComponent(key)}`}
                    className="group block"
                    title={`${p.person || "未指定"}：${p.pending_count} 张未报销，¥${formatMoney(total)}`}
                  >
                    <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                      <span className={`truncate group-hover:underline ${p.person ? (active ? "font-semibold" : "") : "text-stone-400"}`}>
                        {p.person || "未指定"}
                      </span>
                      <span className="num shrink-0 text-stone-600">
                        ¥{formatMoney(total)}
                        <span className="ml-2 inline-block w-12 text-right text-xs text-stone-400">{p.pending_count} 张</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-stone-100">
                      {total > 0 && (
                        <div
                          className="h-2 rounded-full"
                          style={{ width: `${Math.max(1, (total / maxPending) * 100)}%`, background: "var(--color-chart)" }}
                        />
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="card">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3">
          <h2 className="font-medium">{month ? `${month} 月发票` : "最近录入"}</h2>
          {month ? (
            <Link href={`/invoices?${listRange}${pq}`} className="text-sm text-stone-500 hover:text-ink">
              {d.periodSum.count > d.recent.length ? `查看全部 ${d.periodSum.count} 张` : "在列表中查看"} →
            </Link>
          ) : (
            <Link href={person ? `/invoices?${pq.slice(1)}` : "/invoices"} className="text-sm text-stone-500 hover:text-ink">全部发票 →</Link>
          )}
        </div>
        {month && d.recent.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-stone-400">{month} 月没有发票</p>
        ) : d.recent.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <p className="text-sm text-stone-500">还没有发票</p>
            <Link href="/invoices/new" className="btn-primary mt-4">录入第一张发票</Link>
          </div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {d.recent.map((inv) => (
              <li key={inv.id}>
                <Link href={`/invoices/${inv.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-stone-50">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{inv.seller_name || inv.item_name || "（未填写销售方）"}</div>
                    <div className="num mt-0.5 text-xs text-stone-500">
                      {inv.person && !person ? `${inv.person} · ` : ""}{inv.issue_date} · {inv.category} · No.{inv.invoice_number}
                    </div>
                  </div>
                  <StatusBadge status={inv.status} />
                  <div className="num w-28 text-right text-sm font-medium">¥{formatMoney(inv.total_amount)}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  href,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  href?: string;
  accent?: boolean;
}) {
  const body = (
    <>
      <div className="text-xs text-stone-500">{label}</div>
      <div className={`num mt-2 truncate text-xl font-semibold tracking-tight sm:text-2xl ${accent ? "text-accent" : ""}`}>{value}</div>
      <div className="mt-1 text-xs text-stone-400">{sub}</div>
    </>
  );
  return href ? (
    <Link href={href} className="card block p-4 transition hover:border-stone-300">{body}</Link>
  ) : (
    <div className="card p-4">{body}</div>
  );
}
