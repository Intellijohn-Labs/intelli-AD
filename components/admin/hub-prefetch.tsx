"use client";

import { useEffect, type ReactNode } from "react";
import { prefetch } from "@/lib/swr-lite";

/** Warms the in-memory cache for a module's data when the pointer, keyboard focus or a finger reaches its card. */
export function PrefetchOnIntent({ urls, children, className }: { urls: string[]; children: ReactNode; className?: string }) {
  const warm = () => urls.forEach((u) => prefetch(u));
  return <div className={className} onPointerEnter={warm} onFocusCapture={warm} onTouchStart={warm}>{children}</div>;
}

/** On landing on the hub, quietly warms the key module endpoints once the browser is idle (never blocks the first paint). */
export function IdlePrefetch({ urls }: { urls: string[] }) {
  useEffect(() => {
    const run = () => urls.forEach((u) => prefetch(u));
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (n: number) => void };
    if (w.requestIdleCallback) { const id = w.requestIdleCallback(run, { timeout: 2500 }); return () => w.cancelIdleCallback?.(id); }
    const t = setTimeout(run, 800); return () => clearTimeout(t);
  }, [urls]);
  return null;
}
