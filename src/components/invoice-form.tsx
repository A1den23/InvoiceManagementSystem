"use client";

import Link from "next/link";
import { startTransition, useActionState, useRef, useState } from "react";
import { saveInvoice } from "@/app/actions";
import { ACCEPTED_MIME, CATEGORIES, INVOICE_TYPES, MAX_FILE_BYTES, STATUSES } from "@/lib/constants";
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

export function InvoiceForm({
  initial,
  categories,
  people = [],
  existingAttachments = 0,
}: {
  initial: InvoiceFormValues;
  categories: string[];
  people?: string[];
  existingAttachments?: number;
}) {
  const [state, action, saving] = useActionState(saveInvoice, undefined);
  const [v, setV] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [parse, setParse] = useState<{ status: "idle" | "loading" | "done" | "error"; message?: string; duplicateId?: number | null; filled?: number }>({ status: "idle" });
  const [highlight, setHighlight] = useState<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);

  const set = (k: Key) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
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
    setV((p) => {
      if (changed !== "total_amount" && isNum(p.amount) && isNum(p.tax_amount)) {
        return { ...p, total_amount: (toNum(p.amount) + toNum(p.tax_amount)).toFixed(2) };
      }
      if (changed === "total_amount" && isNum(p.total_amount) && isNum(p.tax_amount) && !isNum(p.amount)) {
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
      return;
    }
    setFiles(picked);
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
      const fields = json.fields ?? {};
      const keys = Object.keys(fields) as (keyof ParsedInvoice)[];
      // 只覆盖空白字段（新建时全部覆盖），避免冲掉手动输入
      const isNew = !initial.id;
      const applied: string[] = [];
      setV((p) => {
        const next = { ...p };
        for (const k of keys) {
          const val = fields[k];
          if (!val) continue;
          if (isNew || !p[k as Key] || p[k as Key] === initial[k as Key]) {
            next[k as Key] = val;
            applied.push(k);
          }
        }
        return next;
      });
      setHighlight(new Set(applied));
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
        <Field label="金额（不含税）">
          <input name="amount" value={v.amount} onChange={set("amount")} onBlur={() => recalc("amount")} inputMode="decimal" placeholder="0.00" className={"input num" + hl("amount")} />
        </Field>
        <Field label="税率">
          <input name="tax_rate" value={v.tax_rate} onChange={set("tax_rate")} list="rate-list" placeholder="如 6%" className={"input num" + hl("tax_rate")} />
          <datalist id="rate-list">
            {["13%", "9%", "6%", "3%", "1%", "0%", "免税", "不征税"].map((r) => <option key={r} value={r} />)}
          </datalist>
        </Field>
        <Field label="税额">
          <input name="tax_amount" value={v.tax_amount} onChange={set("tax_amount")} onBlur={() => recalc("tax_amount")} inputMode="decimal" placeholder="0.00" className={"input num" + hl("tax_amount")} />
        </Field>
        <Field label="价税合计">
          <input name="total_amount" value={v.total_amount} onChange={set("total_amount")} onBlur={() => recalc("total_amount")} inputMode="decimal" placeholder="0.00" className={"input num font-semibold" + hl("total_amount")} />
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

function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}
