import { isAuthenticated } from "@/lib/auth";
import { getAttachment } from "@/lib/invoices";

export async function GET(request: Request, ctx: RouteContext<"/api/attachments/[id]">) {
  if (!(await isAuthenticated())) return new Response("未登录", { status: 401 });
  const { id } = await ctx.params;
  const n = Number(id);
  const file = Number.isInteger(n) ? await getAttachment(n) : null;
  if (!file) return new Response("Not found", { status: 404 });

  const download = new URL(request.url).searchParams.has("download");
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime_type,
      "Content-Length": String(file.size),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
