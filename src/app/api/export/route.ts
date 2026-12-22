import { isAuthenticated } from "@/lib/auth";
import { invoicesToCsv } from "@/lib/csv";
import { allInvoicesForExport, parseFilters } from "@/lib/invoices";
import { todayCN } from "@/lib/format";

export async function GET(request: Request) {
  if (!(await isAuthenticated())) return new Response("未登录", { status: 401 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const rows = await allInvoicesForExport(parseFilters(sp));

  return new Response(invoicesToCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="invoices-${todayCN()}.csv"; filename*=UTF-8''${encodeURIComponent(`发票导出-${todayCN()}.csv`)}`,
    },
  });
}
