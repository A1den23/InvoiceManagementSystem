"use client";

import { useEffect, useRef, useState } from "react";
import { deleteAttachment } from "@/app/actions";
import { formatBytes } from "@/lib/format";
import { ConfirmButton } from "./confirm-button";

export type AttachmentItem = { id: number; filename: string; mime_type: string; size: number };

export function AttachmentViewer({ attachments }: { attachments: AttachmentItem[] }) {
  const [activeId, setActiveId] = useState(attachments[0]?.id);
  const active = attachments.find((a) => a.id === activeId) ?? attachments[0];
  if (!active) return null;
  const src = `/api/attachments/${active.id}`;

  return (
    <div>
      {attachments.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto border-b border-stone-100 px-5 py-2.5">
          {attachments.map((a, i) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setActiveId(a.id)}
              title={a.filename}
              className={`max-w-48 shrink-0 truncate rounded-md px-2.5 py-1 text-xs transition ${
                a.id === active.id ? "bg-ink text-white" : "bg-stone-100 text-stone-600 hover:bg-stone-200"
              }`}
            >
              {i + 1}. {a.filename}
            </button>
          ))}
        </div>
      )}

      <div className="bg-stone-100/70 p-4 sm:p-6">
        <a href={src} target="_blank" rel="noopener" title="在新标签页查看原件" className="group block">
          {active.mime_type === "application/pdf" ? (
            <PdfPages key={active.id} src={src} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={active.filename}
              className="mx-auto max-h-[75vh] rounded-sm bg-white shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_-8px_rgba(0,0,0,0.12)] transition group-hover:shadow-[0_2px_6px_rgba(0,0,0,0.1),0_12px_32px_-8px_rgba(0,0,0,0.18)]"
            />
          )}
        </a>
      </div>

      <div className="flex items-center gap-3 border-t border-stone-100 px-5 py-3 text-sm">
        <div className="min-w-0 flex-1">
          <div className="truncate text-stone-800" title={active.filename}>{active.filename}</div>
          <div className="num text-xs text-stone-400">{formatBytes(active.size)}</div>
        </div>
        <a href={src} target="_blank" rel="noopener" className="btn-secondary px-2.5 py-1.5 text-xs">查看原件</a>
        <a href={`${src}?download`} className="btn-secondary px-2.5 py-1.5 text-xs">下载</a>
        <form action={deleteAttachment}>
          <input type="hidden" name="id" value={active.id} />
          <ConfirmButton message={`删除附件「${active.filename}」？`} className="btn px-2 py-1.5 text-xs text-stone-400 hover:text-red-700">
            删除
          </ConfirmButton>
        </form>
      </div>
    </div>
  );
}

/** 用 pdf.js 把每一页渲染成“纸张”，替代浏览器自带的 PDF 阅读器 */
function PdfPages({ src }: { src: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let lastWidth = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let doc: Awaited<ReturnType<typeof import("unpdf").getDocumentProxy>> | undefined;

    async function render() {
      if (!doc || !container) return;
      const width = container.clientWidth;
      if (!width || width === lastWidth) return;
      lastWidth = width;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const canvases: HTMLCanvasElement[] = [];
      for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
        const page = await doc.getPage(i);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: (width / base.width) * dpr });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = "100%";
        canvas.style.aspectRatio = `${viewport.width} / ${viewport.height}`;
        canvas.className = "block rounded-sm bg-white shadow-[0_1px_3px_rgba(0,0,0,0.08),0_8px_24px_-8px_rgba(0,0,0,0.12)] transition group-hover:shadow-[0_2px_6px_rgba(0,0,0,0.1),0_12px_32px_-8px_rgba(0,0,0,0.18)]";
        await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
        if (cancelled) return;
        canvases.push(canvas);
      }
      container.replaceChildren(...canvases);
      setStatus("ready");
    }

    (async () => {
      try {
        const [{ getDocumentProxy }, res] = await Promise.all([import("unpdf"), fetch(src)]);
        if (!res.ok) throw new Error(String(res.status));
        doc = await getDocumentProxy(new Uint8Array(await res.arrayBuffer()));
        if (!cancelled) await render();
      } catch (e) {
        console.error(e);
        if (!cancelled) setStatus("error");
      }
    })();

    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => render().catch(() => {}), 150);
    });
    ro.observe(container);
    return () => {
      cancelled = true;
      ro.disconnect();
      clearTimeout(timer);
      doc?.loadingTask.destroy();
    };
  }, [src]);

  return (
    <div className="relative">
      <div ref={containerRef} className="space-y-4" />
      {status === "loading" && (
        <div className="aspect-[3/2] w-full animate-pulse rounded-sm bg-white/70" aria-label="正在加载预览" />
      )}
      {status === "error" && (
        <div className="flex aspect-[3/2] w-full flex-col items-center justify-center rounded-sm bg-white text-sm text-stone-500">
          无法预览此 PDF
          <span className="mt-1 text-xs text-stone-400">点击在新标签页查看原件</span>
        </div>
      )}
    </div>
  );
}
