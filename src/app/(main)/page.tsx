import Link from "next/link";
import { getDashboard } from "@/lib/invoices";
import { formatMoney, todayCN } from "@/lib/format";
import { MonthlyChart } from "@/components/monthly-chart";
import { StatusBadge } from "@/components/status-badge";

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const today = todayCN();
  const thisYear = Number(today.slice(0, 4));
  const y = Number(sp.year);
  const year = Number.isInteger(y) && y > 1990 && y < 2200 ? y : thisYear;

  const d = await getDashboard(year);
  const years = Array.from(new Set([thisYear, year, ...d.years])).sort((a, b) => b - a);
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const m = d.monthly.find((x) => x.month === i + 1);
    return { month: i + 1, total: Number(m?.total ?? 0), count: m?.count ?? 0 };
  });
  const yearTotal = Number(d.yearSum.total);
  const maxCat = Math.max(1, ...d.categories.map((c) => Number(c.total)));
  const thisMonth = year === thisYear ? monthly[Number(today.slice(5, 7)) - 1] : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">概览</h1>
          <p className="mt-1 text-sm text-stone-500">按开票日期统计</p>
        </div>
        <div className="flex gap-1 rounded-lg border border-stone-200 bg-white p-1 text-sm">
          {years.slice(0, 5).map((yy) => (
            <Link
              key={yy}
              href={yy === thisYear ? "/" : `/?year=${yy}`}
              className={`num rounded-md px-2.5 py-1 ${yy === year ? "bg-ink text-white" : "text-stone-600 hover:bg-stone-100"}`}
            >
              {yy}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`${year} 年合计`} value={`¥${formatMoney(yearTotal)}`} sub={`${d.yearSum.count} 张发票`} />
        <Stat label={`${year} 年税额`} value={`¥${formatMoney(d.yearSum.tax)}`} sub="可抵扣参考" />
        <Stat
          label="待报销"
          value={`¥${formatMoney(d.outstanding.pending_total)}`}
          sub={`${d.outstanding.pending_count} 张未报销`}
          href="/invoices?status=pending"
          accent
        />
        <Stat
          label="报销中"
          value={`¥${formatMoney(d.outstanding.submitted_total)}`}
          sub={`${d.outstanding.submitted_count} 张已提交`}
          href="/invoices?status=submitted"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-3">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-medium">月度金额</h2>
            {thisMonth && (
              <span className="num text-xs text-stone-500">本月 ¥{formatMoney(thisMonth.total)}</span>
            )}
          </div>
          <MonthlyChart data={monthly} year={year} />
        </section>

        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-4 font-medium">分类占比</h2>
          {d.categories.length === 0 ? (
            <p className="py-10 text-center text-sm text-stone-400">暂无数据</p>
          ) : (
            <ul className="space-y-3">
              {d.categories.map((c) => {
                const total = Number(c.total);
                return (
                  <li key={c.category}>
                    <Link
                      href={`/invoices?category=${encodeURIComponent(c.category)}&from=${year}-01-01&to=${year}-12-31`}
                      className="group block"
                      title={`${c.category}：${c.count} 张，¥${formatMoney(total)}`}
                    >
                      <div className="mb-1 flex items-baseline justify-between text-sm">
                        <span className="group-hover:underline">{c.category}</span>
                        <span className="num text-stone-600">
                          ¥{formatMoney(total)}
                          <span className="ml-2 inline-block w-11 text-right text-xs text-stone-400">
                            {yearTotal > 0 ? ((total / yearTotal) * 100).toFixed(1) : "0.0"}%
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

      <section className="card">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3">
          <h2 className="font-medium">最近录入</h2>
          <Link href="/invoices" className="text-sm text-stone-500 hover:text-ink">全部发票 →</Link>
        </div>
        {d.recent.length === 0 ? (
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
                      {inv.issue_date} · {inv.category} · No.{inv.invoice_number}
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
