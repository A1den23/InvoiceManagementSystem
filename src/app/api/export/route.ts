import { isAuthenticated } from "@/lib/auth";
import { allInvoicesForExport, parseFilters } from "@/lib/invoices";
import { STATUSES } from "@/lib/constants";
import { todayCN } from "@/lib/format";

function csvCell(v: unknown): string {
  let s = v == null ? "" : String(v);
  // 防止 CSV 公式注入
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: Request) {
  if (!(await isAuthenticated())) return new Response("未登录", { status: 401 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const rows = await allInvoicesForExport(parseFilters(sp));

  const header = [
    "开票日期", "发票类型", "发票代码", "发票号码", "销售方", "销售方税号", "购买方", "购买方税号",
    "项目名称", "金额", "税率", "税额", "价税合计", "分类", "报销人", "报销状态", "报销日期", "备注",
  ];
  const lines = [header.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.issue_date, r.invoice_type, r.invoice_code, r.invoice_number, r.seller_name, r.seller_tax_id,
        r.buyer_name, r.buyer_tax_id, r.item_name, r.amount, r.tax_rate, r.tax_amount, r.total_amount,
        r.category, r.person, STATUSES[r.status as keyof typeof STATUSES]?.label ?? r.status, r.reimbursed_at ?? "", r.notes,
      ].map(csvCell).join(","),
    );
  }
  // 加 BOM，Excel 打开中文不乱码
  const body = "﻿" + lines.join("\r\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="invoices-${todayCN()}.csv"; filename*=UTF-8''${encodeURIComponent(`发票导出-${todayCN()}.csv`)}`,
    },
  });
}
