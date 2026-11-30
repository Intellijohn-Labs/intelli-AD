"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * A tiny stale-while-revalidate cache for read endpoints. Data lives in memory for the tab: a repeat visit renders the last answer immediately and
 * refreshes it silently, requests for the same URL are shared, and optimistic edits (`mutate`) update every component showing that data.
 */
interface Entry { data: unknown; at: number; error: string | null }
const cache = new Map<string, Entry>(), inflight = new Map<string, Promise<unknown>>(), subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
const EMPTY: Entry = { data: undefined, at: 0, error: null };

/** The cached answer for `url`, if any (no network). */
export const peek = <T,>(url: string) => cache.get(url)?.data as T | undefined;

/** Fetches `url` (shared with any request already in flight) and stores the answer. Resolves with the data; rejects with the server's message. */
export function revalidate<T>(url: string): Promise<T> {
  const running = inflight.get(url); if (running) return running as Promise<T>;
  const p = (async () => {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.redirected || !(r.headers.get("content-type") ?? "").includes("json")) throw new Error("Sign in again to continue.");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((j as { error?: string }).error ?? `Request failed (${r.status})`);
      cache.set(url, { data: j, at: Date.now(), error: null }); notify(); return j as T;
    } catch (e) {
      const prev = cache.get(url); cache.set(url, { data: prev?.data, at: prev?.at ?? 0, error: e instanceof Error ? e.message : "Request failed" }); notify(); throw e;
    } finally { inflight.delete(url); }
  })();
  inflight.set(url, p); return p;
}

/** Warms the cache in the background (hover / idle). Skips URLs that were refreshed within `maxAge` ms. */
export function prefetch(url: string, maxAge = 20000) {
  const e = cache.get(url); if ((e && Date.now() - e.at < maxAge) || inflight.has(url)) return;
  void revalidate(url).catch(() => undefined);
}

/** Optimistic local edit of a cached answer; call `revalidate(url)` afterwards (or on failure) to reconcile with the server. */
export function mutateCache<T>(url: string, update: (d: T | undefined) => T) {
  const e = cache.get(url); cache.set(url, { data: update(e?.data as T | undefined), at: e?.at ?? Date.now(), error: e?.error ?? null }); notify();
}

export function useSwr<T>(url: string | null, opts: { maxAge?: number; focus?: boolean } = {}) {
  const { maxAge = 20000, focus = false } = opts;
  const entry = useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => (url ? cache.get(url) ?? EMPTY : EMPTY), () => EMPTY);
  useEffect(() => {
    if (!url) return;
    const e = cache.get(url); if (!e || Date.now() - e.at > maxAge) void revalidate(url).catch(() => undefined);
    if (!focus) return;
    const f = () => { if (document.visibilityState === "visible") void revalidate(url).catch(() => undefined); };
    document.addEventListener("visibilitychange", f); window.addEventListener("focus", f);
    return () => { document.removeEventListener("visibilitychange", f); window.removeEventListener("focus", f); };
  }, [url, maxAge, focus]);
  const reload = useCallback(() => (url ? revalidate<T>(url) : Promise.resolve(undefined as T)), [url]);
  const mutate = useCallback((update: (d: T | undefined) => T) => { if (url) mutateCache<T>(url, update); }, [url]);
  return { data: entry.data as T | undefined, error: entry.error, loading: !!url && entry.data === undefined && !entry.error, reload, mutate };
}
