import type { Bundle } from "./bundle";

/** 在浏览器中下载选中发票的附件并打包为 ZIP；任何一个文件失败则整体报错，避免得到不完整的压缩包 */
export async function downloadBundle(ids: number[], onProgress: (done: number, total: number) => void): Promise<Bundle> {
  const res = await fetch("/api/export/bundle", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error ?? "打包失败，请重试");
  }
  const bundle = (await res.json()) as Bundle;

  const { zipSync, strToU8 } = await import("fflate");
  // PDF 和图片本身已压缩，直接存储即可
  const entries: Record<string, [Uint8Array, { level: 0 | 6 }]> = {
    [bundle.csv.path]: [strToU8(bundle.csv.content), { level: 6 }],
  };
  const total = bundle.files.length;
  let next = 0;
  let done = 0;
  onProgress(0, total);
  async function worker() {
    while (next < total) {
      const f = bundle.files[next++];
      const r = await fetch(`/api/attachments/${f.id}`);
      if (!r.ok) throw new Error(`「${f.path}」下载失败，请重试`);
      entries[f.path] = [new Uint8Array(await r.arrayBuffer()), { level: 0 }];
      onProgress(++done, total);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, total) }, worker));

  const url = URL.createObjectURL(new Blob([zipSync(entries) as Uint8Array<ArrayBuffer>], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = bundle.zipName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return bundle;
}
