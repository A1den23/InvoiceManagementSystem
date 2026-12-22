import { STATUSES } from "./constants";
import type { Invoice } from "./invoices";

function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  // 防止 CSV 公式注入
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 生成发票清单 CSV；传入 fileNames（发票 id → 附件文件名）时末尾多一列 “附件” */
export function invoicesToCsv(rows: Invoice[], fileNames?: Map<number, string[]>): string {
  const header = [
    "开票日期", "发票类型", "发票代码", "发票号码", "销售方", "销售方税号", "购买方", "购买方税号",
    "项目名称", "金额", "税率", "税额", "价税合计", "分类", "报销人", "报销状态", "报销日期", "备注",
  ];
  if (fileNames) header.push("附件");
  const lines = [header.join(",")];
  for (const r of rows) {
    const cells: unknown[] = [
      r.issue_date, r.invoice_type, r.invoice_code, r.invoice_number, r.seller_name, r.seller_tax_id,
      r.buyer_name, r.buyer_tax_id, r.item_name, r.amount, r.tax_rate, r.tax_amount, r.total_amount,
      r.category, r.person, STATUSES[r.status as keyof typeof STATUSES]?.label ?? r.status, r.reimbursed_at ?? "", r.notes,
    ];
    if (fileNames) cells.push(fileNames.get(r.id)?.join("\n") ?? "（无附件）");
    lines.push(cells.map(csvCell).join(","));
  }
  // 加 BOM，Excel 打开中文不乱码
  return "\uFEFF" + lines.join("\r\n");
}
