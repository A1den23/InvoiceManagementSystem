"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import { saveInvoice } from "@/app/actions";
import {
  ACCEPTED_MIME,
  AMOUNT_KEYS,
  CATEGORIES,
  INVOICE_TYPES,
  MAX_FILE_BYTES,
  STATUSES,
  type AmountKey,
  type LockedAmounts,
} from "@/lib/constants";
import { formatBytes } from "@/lib/format";
import type { ParsedInvoice } from "@/lib/parse-invoice";

export type InvoiceFormValues = {
  id?: number;
  invoice_type: string;
  invoice_code: string;
  invoice_number: string;
  issue_date: string;
  seller_name: string;
  seller_tax_id: string;
  buyer_name: string;
  buyer_tax_id: string;
  item_name: string;
  amount: string;
  tax_amount: string;
  total_amount: string;
  tax_rate: string;
  category: string;
  person: string;
  status: string;
  reimbursed_at: string;
  notes: string;
};

type Key = keyof Omit<InvoiceFormValues, "id">;

const toNum = (s: string) => Number(s.replace(/[,，¥￥\s]/g, ""));
const isNum = (s: string) => s.trim() !== "" && Number.isFinite(toNum(s));
const isAmountKey = (k: string): k is AmountKey => (AMOUNT_KEYS as readonly string[]).includes(k);
const AMOUNT_LABELS: Record<AmountKey, string> = {
  amount: "金额",
  tax_amount: "税额",
  total_amount: "价税合计",
  tax_rate: "税率",
};

export function InvoiceForm({
  initial,
  categories,
  people = [],
  existingAttachments = 0,
  locked,
  previousAmounts = {},
  unverifiedAmounts,
}: {
  initial: InvoiceFormValues;
  categories: string[];
  people?: string[];
  existingAttachments?: number;
  /** 已保存的 PDF 附件中识别出的金额：锁定，不可修改 */
  locked?: LockedAmounts;
  /** 与 PDF 不一致、将被更正的原保存值 */
  previousAmounts?: LockedAmounts;
  /** 已保存的 PDF 中识别出但未通过核对的金额字段 */
  unverifiedAmounts?: AmountKey[];
}) {
  const [state, action, saving] = useActionState(saveInvoice, undefined);
  const [v, setV] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [parse, setParse] = useState<{ status: "idle" | "loading" | "done" | "error"; message?: string; duplicateId?: number | null; filled?: number }>({ status: "idle" });
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  // 本次上传的 PDF 中识别出的金额（已有 PDF 附件时以已有的为准，与服务端一致）
  const [uploadLock, setUploadLock] = useState<LockedAmounts | null>(null);
  const [uploadUnverified, setUploadUnverified] = useState<AmountKey[] | null>(null);
  const lock = locked ?? uploadLock;
  const isLocked = (k: AmountKey) => lock?.[k] !== undefined;
  // 识别出但未通过核对的金额：可以修改，提示对照 PDF 确认
  const unverified = (locked ? unverifiedAmounts : uploadUnverified ?? unverifiedAmounts) ?? [];

  const set = (k: Key) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    if (isAmountKey(k) && isLocked(k)) return;
    const value = e.target.value;
    setV((prev) => ({ ...prev, [k]: value }));
    setHighlight((h) => {
      if (!h.has(k)) return h;
      const n = new Set(h);
      n.delete(k);
      return n;
    });
  };

  // 金额联动：填写金额与税额后自动计算价税合计；填写合计与税额后反推金额
  function recalc(changed: "amount" | "tax_amount" | "total_amount") {
    if (isLocked(changed)) return;
    setV((p) => {
      if (changed !== "total_amount" && !isLocked("total_amount") && isNum(p.amount) && isNum(p.tax_amount)) {
        return { ...p, total_amount: (toNum(p.amount) + toNum(p.tax_amount)).toFixed(2) };
      }
      if (changed === "total_amount" && !isLocked("amount") && isNum(p.total_amount) && isNum(p.tax_amount) && !isNum(p.amount)) {
        return { ...p, amount: (toNum(p.total_amount) - toNum(p.tax_amount)).toFixed(2) };
      }
      return p;
    });
  }

  async function onFiles(list: FileList | null) {
    const picked = Array.from(list ?? []);
    const bad = picked.find((f) => f.size > MAX_FILE_BYTES || !ACCEPTED_MIME.includes(f.type));
    if (bad) {
      setParse({ status: "error", message: `「${bad.name}」${bad.size > MAX_FILE_BYTES ? "超过 4MB" : "格式不支持（仅 PDF / PNG / JPG / WebP）"}` });
      if (fileRef.current) fileRef.current.value = "";
      setFiles([]);
      setUploadLock(null);
      setUploadUnverified(null);
      return;
    }
    setFiles(picked);
    setUploadLock(null);
    setUploadUnverified(null);
    const pdf = picked.find((f) => f.type === "application/pdf");
    if (!pdf) {
      setParse({ status: "idle" });
      return;
    }
    setParse({ status: "loading" });
    try {
      const fd = new FormData();
      fd.set("file", pdf);
      const res = await fetch("/api/parse", { method: "POST", body: fd });
      const json = (await res.json()) as { fields?: ParsedInvoice; duplicateId?: number | null; message?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? "识别失败");
      const { verified = [], ...fields } = json.fields ?? {};
      const keys = Object.keys(fields) as Key[];
      // 只覆盖空白字段（新建时全部覆盖），避免冲掉手动输入
      const isNew = !initial.id;
      // 没有已锁定的 PDF 时，这份 PDF 中通过核对的金额锁定（保存时服务端同样以 PDF 为准）
      const lockKeys = locked || !fields.total_amount ? [] : AMOUNT_KEYS.filter((k) => fields[k] && verified.includes(k));
      const newLock: LockedAmounts | null = lockKeys.length
        ? Object.fromEntries(lockKeys.map((k) => [k, fields[k]!]))
        : null;
      const applied: string[] = [];
      setV((p) => {
        const next = { ...p };
        for (const k of keys) {
          const val = fields[k as keyof typeof fields];
          if (!val) continue;
          if (isAmountKey(k)) {
            if (locked) continue; // 已有 PDF 锁定的金额不被覆盖
            if (newLock?.[k] !== undefined) {
              next[k] = val;
              applied.push(k);
              continue;
            }
          }
          if (isNew || !p[k as Key] || p[k as Key] === initial[k as Key]) {
            next[k as Key] = val;
            applied.push(k);
          }
        }
        return next;
      });
      setHighlight(new Set(applied));
      setUploadLock(newLock);
      if (!locked && fields.total_amount) {
        setUploadUnverified(AMOUNT_KEYS.filter((k) => fields[k] && !lockKeys.includes(k)));
      }
      setParse({
        status: "done",
        filled: keys.length,
        duplicateId: json.duplicateId,
        message: keys.length ? undefined : json.message ?? "未能从 PDF 中识别出字段，请手动填写",
      });
    } catch (e) {
      setParse({ status: "error", message: e instanceof Error ? e.message : "识别失败" });
    }
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  }

  const hl = (k: string) => (highlight.has(k) ? " bg-amber-50 border-amber-300" : "");
  // 锁定的金额字段：只读并以灰底显示（覆盖高亮）
  const amountProps = (k: AmountKey) =>
    isLocked(k)
      ? { readOnly: true, title: "金额以发票 PDF 为准，不能修改", className: " bg-stone-100 text-stone-700 cursor-not-allowed focus:ring-0" }
      : { className: unverified.includes(k) ? " border-amber-400 bg-amber-50" : hl(k) };
  const corrected = (Object.keys(previousAmounts) as AmountKey[]).filter((k) => previousAmounts[k] !== undefined);
  const allCategories = Array.from(new Set([...CATEGORIES, ...categories]));

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      {initial.id && <input type="hidden" name="id" value={initial.id} />}

      {/* 上传与识别 */}
      <section className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-medium">发票文件</h2>
            <p className="mt-1 text-xs text-stone-500">
              上传电子发票 PDF 可自动识别并填写字段；也支持图片（PNG / JPG / WebP），单个文件不超过 4MB。
              {existingAttachments > 0 && ` 已有 ${existingAttachments} 个附件，新上传的会追加保存。`}
            </p>
          </div>
        </div>
        <label
          className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-stone-300 bg-stone-50/60 px-4 py-7 text-center transition hover:border-stone-400 hover:bg-stone-50"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (fileRef.current && e.dataTransfer.files.length) {
              fileRef.current.files = e.dataTransfer.files;
              onFiles(e.dataTransfer.files);
            }
          }}
        >
          <span className="text-sm font-medium text-stone-700">点击选择或拖入文件</span>
          <span className="mt-1 text-xs text-stone-500">可多选</span>
          <input
            ref={fileRef}
            type="file"
            name="files"
            multiple
            accept={ACCEPTED_MIME.join(",")}
            className="sr-only"
            onChange={(e) => onFiles(e.target.files)}
          />
        </label>
        {files.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {files.map((f) => (
              <li key={f.name + f.size} className="flex justify-between gap-3 text-stone-700">
                <span className="truncate">{f.name}</span>
                <span className="num shrink-0 text-xs text-stone-400">{formatBytes(f.size)}</span>
              </li>
            ))}
          </ul>
        )}
        {parse.status === "loading" && <p className="mt-3 text-sm text-stone-500">正在识别 PDF…</p>}
        {parse.status === "done" && parse.filled! > 0 && (
          <p className="mt-3 text-sm text-emerald-700">已识别 {parse.filled} 个字段（黄色高亮），请核对后保存。</p>
        )}
        {parse.message && (
          <p className={`mt-3 text-sm ${parse.status === "error" ? "text-red-700" : "text-stone-600"}`}>{parse.message}</p>
        )}
        {parse.duplicateId && parse.duplicateId !== initial.id && (
          <p className="mt-2 text-sm text-red-700">
            这张发票似乎已经录入过：<Link className="underline" href={`/invoices/${parse.duplicateId}`} target="_blank">查看已有记录</Link>
          </p>
        )}
      </section>

      {/* 基本信息 */}
      <section className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="font-medium sm:col-span-2 lg:col-span-4">基本信息</h2>
        <Field label="发票类型" className="sm:col-span-2">
          <select name="invoice_type" value={v.invoice_type} onChange={set("invoice_type")} className={"input" + hl("invoice_type")}>
            {INVOICE_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="开票日期 *">
          <input type="date" name="issue_date" required value={v.issue_date} onChange={set("issue_date")} className={"input num" + hl("issue_date")} />
        </Field>
        <Field label="分类">
          <input name="category" list="category-list" value={v.category} onChange={set("category")} className={"input" + hl("category")} />
          <datalist id="category-list">
            {allCategories.map((c) => <option key={c} value={c} />)}
          </datalist>
        </Field>
        <Field label="发票号码 *" className="sm:col-span-1 lg:col-span-2">
          <input name="invoice_number" required value={v.invoice_number} onChange={set("invoice_number")} inputMode="numeric" className={"input num font-mono" + hl("invoice_number")} />
        </Field>
        <Field label="发票代码（数电发票无需填写）" className="lg:col-span-2">
          <input name="invoice_code" value={v.invoice_code} onChange={set("invoice_code")} inputMode="numeric" className={"input num font-mono" + hl("invoice_code")} />
        </Field>
        <Field label="项目名称" className="sm:col-span-2 lg:col-span-4">
          <input name="item_name" value={v.item_name} onChange={set("item_name")} placeholder="如 *餐饮服务*餐费" className={"input" + hl("item_name")} />
        </Field>
      </section>

      {/* 金额 */}
      <section className="card grid grid-cols-2 gap-4 p-5 lg:grid-cols-4">
        <h2 className="col-span-2 font-medium lg:col-span-4">金额</h2>
        {(lock || unverified.length > 0) && (
          <div className="col-span-2 -mt-1 space-y-1 rounded-md bg-stone-100 px-3 py-2.5 text-sm text-stone-700 lg:col-span-4" role="note">
            {lock && (
              <p className="flex gap-2">
                <LockIcon className="mt-0.5 size-4 shrink-0 text-stone-500" />
                <span>
                  {locked
                    ? "带锁的金额已与发票 PDF 核对无误并锁定，不能手动修改。如确需修改，请先在详情页删除 PDF 附件。"
                    : "带锁的金额已从 PDF 识别并核对无误，已锁定，保存后也不能修改。"}
                </span>
              </p>
            )}
            {unverified.length > 0 && (
              <p className="flex gap-2 text-amber-800">
                <span aria-hidden className="mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-white">!</span>
                <span>
                  {unverified.map((k) => AMOUNT_LABELS[k]).join("、")}未能通过自动核对，可以修改，请对照 PDF 确认后再保存。
                </span>
              </p>
            )}
            {corrected.length > 0 && (
              <p className="pl-6 text-amber-800">
                原保存的
                {corrected.map((k, idx) => (
                  <span key={k}>
                    {idx > 0 && "、"}
                    {AMOUNT_LABELS[k]}
                    <span className="num">（{k === "tax_rate" ? previousAmounts[k] || "空" : `¥${previousAmounts[k]}`}）</span>
                  </span>
                ))}
                与发票 PDF 不一致，已按 PDF 更正，保存后生效。
              </p>
            )}
          </div>
        )}
        <Field label="金额（不含税）" locked={isLocked("amount")} check={unverified.includes("amount")}>
          <input name="amount" value={v.amount} onChange={set("amount")} onBlur={() => recalc("amount")} inputMode="decimal" placeholder="0.00" {...amountProps("amount")} className={"input num" + amountProps("amount").className} />
        </Field>
        <Field label="税率" locked={isLocked("tax_rate")} check={unverified.includes("tax_rate")}>
          <input name="tax_rate" value={v.tax_rate} onChange={set("tax_rate")} list={isLocked("tax_rate") ? undefined : "rate-list"} placeholder="如 6%" {...amountProps("tax_rate")} className={"input num" + amountProps("tax_rate").className} />
          <datalist id="rate-list">
            {["13%", "9%", "6%", "3%", "1%", "0%", "免税", "不征税"].map((r) => <option key={r} value={r} />)}
          </datalist>
        </Field>
        <Field label="税额" locked={isLocked("tax_amount")} check={unverified.includes("tax_amount")}>
          <input name="tax_amount" value={v.tax_amount} onChange={set("tax_amount")} onBlur={() => recalc("tax_amount")} inputMode="decimal" placeholder="0.00" {...amountProps("tax_amount")} className={"input num" + amountProps("tax_amount").className} />
        </Field>
        <Field label="价税合计" locked={isLocked("total_amount")} check={unverified.includes("total_amount")}>
          <input name="total_amount" value={v.total_amount} onChange={set("total_amount")} onBlur={() => recalc("total_amount")} inputMode="decimal" placeholder="0.00" {...amountProps("total_amount")} className={"input num font-semibold" + amountProps("total_amount").className} />
        </Field>
      </section>

      {/* 交易双方 */}
      <section className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
        <h2 className="font-medium sm:col-span-2">交易双方</h2>
        <Field label="销售方名称">
          <input name="seller_name" value={v.seller_name} onChange={set("seller_name")} className={"input" + hl("seller_name")} />
        </Field>
        <Field label="销售方税号">
          <input name="seller_tax_id" value={v.seller_tax_id} onChange={set("seller_tax_id")} className={"input num font-mono uppercase" + hl("seller_tax_id")} />
        </Field>
        <Field label="购买方名称">
          <input name="buyer_name" value={v.buyer_name} onChange={set("buyer_name")} className={"input" + hl("buyer_name")} />
        </Field>
        <Field label="购买方税号">
          <input name="buyer_tax_id" value={v.buyer_tax_id} onChange={set("buyer_tax_id")} className={"input num font-mono uppercase" + hl("buyer_tax_id")} />
        </Field>
      </section>

      {/* 报销 */}
      <section className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
        <h2 className="font-medium sm:col-span-3">报销</h2>
        <div>
          <Field label="报销人">
            <input
              name="person"
              list="person-list"
              value={v.person}
              onChange={set("person")}
              maxLength={30}
              placeholder="谁的发票"
              autoComplete="off"
              className="input"
            />
            <datalist id="person-list">
              {people.map((p) => <option key={p} value={p} />)}
            </datalist>
          </Field>
          {people.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {people.slice(0, 8).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setV((prev) => ({ ...prev, person: prev.person === p ? "" : p }))}
                  className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ring-inset transition ${
                    v.person === p ? "bg-ink text-white ring-ink" : "text-stone-600 ring-stone-200 hover:bg-stone-50"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>
        <Field label="报销状态">
          <select name="status" value={v.status} onChange={set("status")} className="input">
            {Object.entries(STATUSES).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          </select>
        </Field>
        {v.status === "reimbursed" ? (
          <Field label="报销日期">
            <input type="date" name="reimbursed_at" value={v.reimbursed_at} onChange={set("reimbursed_at")} className="input num" />
          </Field>
        ) : <div className="hidden sm:block" />}
        <Field label="备注" className="sm:col-span-3">
          <textarea name="notes" rows={3} value={v.notes} onChange={set("notes")} className="input" placeholder="出差事由、报销单号等" />
        </Field>
      </section>

      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-stone-200 bg-paper/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
        <button type="submit" disabled={saving || parse.status === "loading"} className="btn-primary min-w-24">
          {saving ? "保存中…" : "保存"}
        </button>
        <Link href={initial.id ? `/invoices/${initial.id}` : "/invoices"} className="btn-secondary">取消</Link>
        {state?.error && (
          <p className="text-sm text-red-700" role="alert">
            {state.error}
            {state.duplicateId && (
              <> · <Link className="underline" href={`/invoices/${state.duplicateId}`}>查看已有记录</Link></>
            )}
          </p>
        )}
      </div>
    </form>
  );
}

function Field({
  label,
  className = "",
  locked = false,
  check = false,
  children,
}: {
  label: string;
  className?: string;
  locked?: boolean;
  /** 未通过自动核对，需对照 PDF 确认 */
  check?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="label">
        {label}
        {locked && <LockIcon className="ml-1 inline size-3 align-[-1px] text-stone-400" aria-label="已锁定" />}
        {check && (
          <span className="ml-1 font-normal text-amber-700">
            <span className="sm:hidden">待核对</span>
            <span className="hidden sm:inline">请对照 PDF 核对</span>
          </span>
        )}
      </span>
      {children}
    </label>
  );
}

function LockIcon({ className = "", ...rest }: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" className={className} aria-hidden={rest["aria-label"] ? undefined : true} role={rest["aria-label"] ? "img" : undefined} {...rest}>
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" strokeLinecap="round" />
    </svg>
  );
}
