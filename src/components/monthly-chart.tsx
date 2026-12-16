"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMoney } from "@/lib/format";

type Point = { month: number; total: number; count: number };

function niceMax(v: number) {
  if (v <= 0) return 100;
  const mag = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * mag * 4 >= v) ?? 10;
  return step * mag * 4;
}

function shortMoney(v: number) {
  if (v >= 10000) return `${+(v / 10000).toFixed(1)}万`;
  return String(Math.round(v));
}

export function MonthlyChart({
  data,
  year,
  selected,
  defaultYear,
  person,
}: {
  data: Point[];
  year: number;
  selected?: number;
  defaultYear: number;
  person?: string;
}) {
  // 点击柱子按月查看；再次点击已选中的月份回到全年
  const hrefFor = (month: number) => {
    const q = new URLSearchParams();
    if (year !== defaultYear) q.set("year", String(year));
    if (month !== selected) q.set("month", String(month));
    if (person) q.set("person", person);
    const qs = q.toString();
    return qs ? `/?${qs}` : "/";
  };

  const [hover, setHover] = useState<number | null>(null);
  const focus = (i: number) => (hover !== null ? hover === i : selected ? selected === i + 1 : true);
  const max = niceMax(Math.max(...data.map((d) => d.total)));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const h = hover !== null ? data[hover] : null;

  return (
    <div>
      <div className="relative flex h-56 pl-10" onMouseLeave={() => setHover(null)}>
        {/* 网格与 Y 轴刻度 */}
        {/* 绘图区：上留 8px 给最高刻度文字，下留 24px 给月份文字；必须与柱子区域的 pt-2 / pb-6 一致 */}
        <div className="pointer-events-none absolute left-0 right-0 top-2 bottom-6">
          {ticks.map((t) => (
            <div
              key={t}
              className="absolute left-0 right-0 flex translate-y-1/2 items-center"
              style={{ bottom: `${(t / max) * 100}%` }}
            >
              <span className="num w-9 pr-2 text-right text-[11px] leading-none text-stone-400">{shortMoney(t)}</span>
              <span className={`h-px flex-1 ${t === 0 ? "bg-stone-300" : "bg-stone-100"}`} />
            </div>
          ))}
        </div>
        {/* 柱 */}
        <div className="relative z-10 flex flex-1 items-stretch gap-[2px]">
          {data.map((d, i) => (
            <Link
              key={d.month}
              href={hrefFor(d.month)}
              scroll={false}
              className="group flex flex-1 flex-col rounded-sm outline-none focus-visible:bg-stone-100"
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-current={selected === d.month ? "true" : undefined}
              aria-label={`${d.month}月：${d.count} 张，¥${formatMoney(d.total)}${selected === d.month ? "（已选中，点击回到全年）" : "，点击查看该月"}`}
            >
              <div className="relative flex flex-1 items-end justify-center pb-6 pt-2">
                <div
                  className="w-full max-w-9 rounded-t-[4px] transition-opacity"
                  style={{
                    height: `${(d.total / max) * 100}%`,
                    background: "var(--color-chart)",
                    opacity: focus(i) ? 1 : 0.35,
                    minHeight: d.total > 0 ? 2 : 0,
                  }}
                />
                <span
                  className={`num absolute bottom-0 whitespace-nowrap text-[11px] leading-4 ${
                    selected === d.month ? "font-semibold text-ink" : "text-stone-500"
                  }`}
                >
                  {d.month}
                  <span className="hidden sm:inline">月</span>
                </span>
              </div>
            </Link>
          ))}
        </div>
        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-20 -translate-x-1/2 rounded-md border border-stone-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: `calc(2.5rem + (100% - 2.5rem) * ${(hover + 0.5) / data.length})` }}
          >
            <div className="font-medium text-ink">{year} 年 {h.month} 月</div>
            <div className="num mt-0.5 text-stone-600">¥{formatMoney(h.total)} · {h.count} 张</div>
            <div className="mt-1 text-[11px] text-stone-400">{selected === h.month ? "点击回到全年" : "点击查看该月"}</div>
          </div>
        )}
      </div>
      <details className="mt-3 text-xs text-stone-500">
        <summary className="cursor-pointer select-none hover:text-ink">查看数据表</summary>
        <table className="num mt-2 w-full max-w-md">
          <thead>
            <tr className="text-left text-stone-400">
              <th className="py-1 font-normal">月份</th>
              <th className="py-1 text-right font-normal">张数</th>
              <th className="py-1 text-right font-normal">金额（元）</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month} className="border-t border-stone-100 text-stone-700">
                <td className="py-1">{d.month}月</td>
                <td className="py-1 text-right">{d.count}</td>
                <td className="py-1 text-right">{formatMoney(d.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
