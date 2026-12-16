"use client";

import { useEffect } from "react";

/** 横向滚动条中，把当前选中项（aria-current）滚到可见位置 */
export function ScrollActiveIntoView({ selector, dep }: { selector: string; dep?: unknown }) {
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(`${selector} [aria-current="page"]`);
    const scroller = el?.closest<HTMLElement>(".overflow-x-auto");
    if (!el || !scroller) return;
    const left = el.offsetLeft - scroller.clientWidth / 2 + el.clientWidth / 2;
    scroller.scrollTo({ left: Math.max(0, left) });
  }, [selector, dep]);
  return null;
}
