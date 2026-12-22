import { isAuthenticated } from "@/lib/auth";
import { planBundle } from "@/lib/bundle";
import { invoicesForBundle } from "@/lib/invoices";

/**
 * 返回打包清单（文件名 + CSV），附件由浏览器逐个下载后在本地压缩：
 * Vercel 函数的响应体上限为 4.5MB，在服务端打包很容易超限。
 */
export async function POST(request: Request) {
  if (!(await isAuthenticated())) return Response.json({ error: "未登录" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((n): n is number => Number.isSafeInteger(n)) : [];
  if (!ids.length) return Response.json({ error: "请先选择发票" }, { status: 400 });
  const { invoices, attachments } = await invoicesForBundle(ids);
  if (!invoices.length) return Response.json({ error: "选中的发票已不存在" }, { status: 404 });
  return Response.json(planBundle(invoices, attachments));
}
