"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { WALLET_CHANGED, type WalletSummary } from "@/lib/wallet-shared";

/** The signed-in user's wallet summary (balance, prices, unlocked templates, passbook), re-read whenever something changes it. `ready` is false until the first answer. */
export function useWallet(limit = 0, enabledProp = true) {
  const { user, ready: authReady } = useAuth(), enabled = enabledProp && authReady && !!user; // signed-out visitors never call /api/wallet (no 401 in the console)
  const [data, setData] = useState<WalletSummary | null>(null), [error, setError] = useState<string | null>(null), [ready, setReady] = useState(false);
  const load = useCallback(async (page = 0) => {
    try {
      const res = await fetch(`/api/wallet?limit=${limit}&page=${page}`, { cache: "no-store" });
      if (res.redirected || !(res.headers.get("content-type") ?? "").includes("json")) { setError("Sign in to use your wallet."); return null; }
      const j = (await res.json().catch(() => ({}))) as WalletSummary & { error?: string };
      if (!res.ok) { setError(j.error ?? "Couldn't load your wallet."); return null; }
      setError(null); if (page === 0) setData(j); return j;
    } catch { setError("Couldn't reach the server."); return null; }
    finally { setReady(true); }
  }, [limit]);
  useEffect(() => {
    if (!enabled) { if (authReady) setReady(true); return; }
    void load();
    const again = () => void load(), vis = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener(WALLET_CHANGED, again); document.addEventListener("visibilitychange", vis);
    return () => { window.removeEventListener(WALLET_CHANGED, again); document.removeEventListener("visibilitychange", vis); };
  }, [load, enabled, authReady]);
  return { data, error, ready, reload: load };
}
