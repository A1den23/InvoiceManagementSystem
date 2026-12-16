"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { bulkAction } from "@/app/actions";
import { STATUSES } from "@/lib/constants";
import { formatMoney } from "@/lib/format";
import { StatusBadge } from "./status-badge";
import type { InvoiceListItem } from "@/lib/invoices";

export function InvoiceTable({
  rows,
  categories,
  people,
}: {
  rows: InvoiceListItem[];
  categories: string[];
  people: string[];
}) {
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pending, startTransition] = useTransition();
  const allChecked = rows.length > 0 && rows.every((r) => selected.has(r.id));

  function toggle(id: number) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  function run(action: string, value?: string) {
    if (!selected.size) return;
    if (action === "delete" && !confirm(`确定删除选中的 ${selected.size} 张发票？附件会一并删除，且无法恢复。`)) return;
    const fd = new FormData();
    fd.set("action", action);
    if (value !== undefined) fd.set("value", value);
    selected.forEach((id) => fd.append("ids", String(id)));
    startTransition(async () => {
      await bulkAction(fd);
      setSelected(new Set());
    });
  }

  if (!rows.length) {
    return <div className="card px-5 py-16 text-center text-sm text-stone-500">没有符合条件的发票</div>;
  }

  return (
    <div className="card overflow-hidden">
      {selected.size > 0 && (
        // 手机上固定在屏幕底部，勾选后不用滚动就能操作
        <div className="fixed inset-x-0 bottom-0 z-30 flex flex-wrap items-center gap-2 border-t border-stone-200 bg-stone-50/95 px-4 py-3 text-sm shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur sm:static sm:border-b sm:border-t-0 sm:bg-stone-50 sm:py-2 sm:shadow-none">
          <span className="mr-2 text-stone-600">已选 {selected.size} 张</span>
          {Object.entries(STATUSES).map(([k, s]) => (
            <button key={k} type="button" disabled={pending} onClick={() => run(k)} className="btn-secondary px-2.5 py-1 text-xs">
              标记为{s.label}
            </button>
          ))}
          <select
            aria-label="修改分类"
            disabled={pending}
            value=""
            onChange={(e) => {
              let category = e.target.value;
              if (category === "__new__") category = prompt("输入新的分类名称")?.trim().slice(0, 30) ?? "";
              if (category) run("category", category);
            }}
            className="rounded-md border border-stone-300 bg-white py-1 pl-2.5 pr-7 text-xs text-stone-800 hover:bg-stone-50 disabled:opacity-50"
          >
            <option value="" disabled>修改分类为…</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
            <option value="__new__">新分类…</option>
          </select>
          <select
            aria-label="修改报销人"
            disabled={pending}
            value=""
            onChange={(e) => {
              let person = e.target.value;
              if (person === "__new__") {
                const input = prompt("输入报销人姓名");
                if (input === null) return;
                person = input.trim().slice(0, 30);
                if (!person) return;
              }
              run("person", person === "__clear__" ? "" : person);
            }}
            className="rounded-md border border-stone-300 bg-white py-1 pl-2.5 pr-7 text-xs text-stone-800 hover:bg-stone-50 disabled:opacity-50"
          >
            <option value="" disabled>修改报销人为…</option>
            {people.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
            <option value="__new__">新报销人…</option>
            <option value="__clear__">清除报销人</option>
          </select>
          <button type="button" disabled={pending} onClick={() => run("delete")} className="btn-danger px-2.5 py-1 text-xs">
            删除
          </button>
          <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-xs text-stone-500 hover:text-ink">
            取消选择
          </button>
        </div>
      )}
      {/* 手机：卡片列表 */}
      <label className="flex items-center gap-3 border-b border-stone-100 bg-stone-50/60 px-4 py-2 text-xs text-stone-500 sm:hidden">
        <input
          type="checkbox"
          checked={allChecked}
          onChange={() => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)))}
          className="size-4 accent-ink"
        />
        全选本页
      </label>
      <ul className={`divide-y divide-stone-100 sm:hidden ${pending ? "opacity-60" : ""}`}>
        {rows.map((r) => (
          <li key={r.id} className={`flex items-start gap-3 px-4 py-3 ${selected.has(r.id) ? "bg-amber-50/40" : ""}`}>
            <input
              type="checkbox"
              aria-label={`选择发票 ${r.invoice_number}`}
              checked={selected.has(r.id)}
              onChange={() => toggle(r.id)}
              className="mt-1 size-4 shrink-0 accent-ink"
            />
            <Link href={`/invoices/${r.id}`} className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium">{r.seller_name || "（未填写销售方）"}</span>
                <span className="num shrink-0 text-sm font-medium">¥{formatMoney(r.total_amount)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="num truncate text-xs text-stone-500">
                  {r.person ? `${r.person} · ` : ""}{r.issue_date} · {r.category}{r.attachment_count > 0 ? " · 📎" : ""}
                </span>
                <StatusBadge status={r.status} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {/* 给手机底部固定的批量操作栏留出空间，避免挡住最后几行 */}
      {selected.size > 0 && <div className="h-36 sm:hidden" aria-hidden />}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[840px] text-sm">
          <thead className="bg-stone-50/60 text-left text-xs text-stone-500">
            <tr>
              <th className="w-10 px-4 py-2.5">
                <input
                  type="checkbox"
                  aria-label="全选"
                  checked={allChecked}
                  onChange={() => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)))}
                  className="size-4 accent-ink"
                />
              </th>
              <th className="px-2 py-2.5 font-medium">开票日期</th>
              <th className="px-2 py-2.5 font-medium">销售方 / 项目</th>
              <th className="px-2 py-2.5 font-medium">报销人</th>
              <th className="px-2 py-2.5 font-medium">分类</th>
              <th className="px-2 py-2.5 font-medium">发票号码</th>
              <th className="px-2 py-2.5 text-right font-medium">价税合计</th>
              <th className="px-2 py-2.5 font-medium">状态</th>
              <th className="w-8 px-2 py-2.5" />
            </tr>
          </thead>
          <tbody className={`divide-y divide-stone-100 ${pending ? "opacity-60" : ""}`}>
            {rows.map((r) => (
              <tr key={r.id} className={`group hover:bg-stone-50 ${selected.has(r.id) ? "bg-amber-50/40" : ""}`}>
                <td className="px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={`选择发票 ${r.invoice_number}`}
                    checked={selected.has(r.id)}
                    onChange={() => toggle(r.id)}
                    className="size-4 accent-ink"
                  />
                </td>
                <td className="num whitespace-nowrap px-2 py-2.5 text-stone-600">{r.issue_date}</td>
                <td className="max-w-72 px-2 py-2.5">
                  <Link href={`/invoices/${r.id}`} className="block truncate font-medium hover:underline">
                    {r.seller_name || "（未填写销售方）"}
                  </Link>
                  <div className="truncate text-xs text-stone-500">{r.item_name || r.invoice_type}</div>
                </td>
                <td className="max-w-24 truncate whitespace-nowrap px-2 py-2.5 text-stone-700" title={r.person}>
                  {r.person || <span className="text-stone-300">—</span>}
                </td>
                <td className="whitespace-nowrap px-2 py-2.5 text-stone-600">{r.category}</td>
                <td className="num whitespace-nowrap px-2 py-2.5 font-mono text-xs text-stone-600">{r.invoice_number}</td>
                <td className="num whitespace-nowrap px-2 py-2.5 text-right font-medium">¥{formatMoney(r.total_amount)}</td>
                <td className="px-2 py-2.5"><StatusBadge status={r.status} /></td>
                <td className="px-2 py-2.5 text-stone-400" title={r.attachment_count ? `${r.attachment_count} 个附件` : "无附件"}>
                  {r.attachment_count > 0 ? "📎" : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
