import type { AttachmentMeta, Invoice } from "./invoices";
import { invoicesToCsv } from "./csv";
import { todayCN } from "./format";

export type Bundle = {
  zipName: string;
  csv: { path: string; content: string };
  files: { id: number; path: string }[];
  invoiceCount: number;
  /** 没有附件、只出现在清单里的发票张数 */
  withoutFiles: number;
};

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** 去掉 Windows / macOS 文件名中不允许的字符 */
function safeName(s: string, max = 60): string {
  return s.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim().slice(0, max).replace(/[. ]+$/, "");
}

/** 规划压缩包内容：附件统一命名；含多个报销人时按人分文件夹 */
export function planBundle(invoices: Invoice[], attachments: Omit<AttachmentMeta, "created_at">[]): Bundle {
  const people = new Set(invoices.map((i) => i.person));
  const used = new Set<string>();
  const names = new Map<number, string[]>();
  const files: Bundle["files"] = [];

  for (const inv of invoices) {
    const folder = people.size > 1 ? `${safeName(inv.person) || "未指定"}/` : "";
    const base = `${folder}${inv.issue_date}_${safeName(inv.seller_name) || "未填写销售方"}_${inv.total_amount}元`;
    for (const a of attachments) {
      if (a.invoice_id !== inv.id) continue;
      const ext = EXT[a.mime_type] ?? "bin";
      let path = `${base}.${ext}`;
      // 同名（同一天同一家同金额，或一张发票多个附件）时加序号；忽略大小写以兼容 Windows
      for (let n = 2; used.has(path.toLowerCase()); n++) path = `${base}_${n}.${ext}`;
      used.add(path.toLowerCase());
      files.push({ id: a.id, path });
      names.set(inv.id, [...(names.get(inv.id) ?? []), path]);
    }
  }

  const cents = invoices.reduce((s, i) => s + Math.round(Number(i.total_amount) * 100), 0);
  const who = people.size === 1 ? safeName(invoices[0].person) : "";
  return {
    zipName: `${["发票", who, `${invoices.length}张`, `${(cents / 100).toFixed(2)}元`, todayCN()].filter(Boolean).join("-")}.zip`,
    csv: { path: "发票清单.csv", content: invoicesToCsv(invoices, names) },
    files,
    invoiceCount: invoices.length,
    withoutFiles: invoices.filter((i) => !names.has(i.id)).length,
  };
}
