"use client";

import Link from "next/link";
import { Loader2, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { formatPaise } from "@/lib/wallet-shared";
import { useSwr } from "@/lib/swr-lite";

const card = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-700 dark:bg-slate-900";
const lbl = "mb-1 block text-sm font-semibold text-slate-800 dark:text-slate-100";
const field = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100";
const btn = "btn-fx inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#D12014] px-4 text-sm font-bold text-white hover:bg-[#A91400] disabled:opacity-60";
interface Row { userId: string; email: string; balancePaise: number; updatedAt: string | null }
const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });

/** /admin/wallets: the three studio prices, and every user's wallet with manual credit / adjustment. */
export function StudioPricingWallets() {
  const toast = useToast();
  const [price, setPrice] = useState({ imageCardRupees: "1", videoGreetingRupees: "2", defaultUnlockRupees: "29" }), [priceBusy, setPriceBusy] = useState(false), [priceMsg, setPriceMsg] = useState(""), [configured, setConfigured] = useState(true);
  const { data: pricing, mutate: mutatePricing } = useSwr<{ configured: boolean; imageCardRupees: number; videoGreetingRupees: number; defaultUnlockRupees: number }>("/api/admin/pricing");
  const dirty = useRef(false);
  useEffect(() => { if (pricing && !dirty.current) { setConfigured(pricing.configured); setPrice({ imageCardRupees: String(pricing.imageCardRupees), videoGreetingRupees: String(pricing.videoGreetingRupees), defaultUnlockRupees: String(pricing.defaultUnlockRupees) }); } }, [pricing]);
  const savePrices = async (e: React.FormEvent) => {
    e.preventDefault(); setPriceMsg(""); setPriceBusy(true);
    const r = await fetch("/api/admin/pricing", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imageCardRupees: Number(price.imageCardRupees), videoGreetingRupees: Number(price.videoGreetingRupees), defaultUnlockRupees: Number(price.defaultUnlockRupees) }) });
    const j = await r.json().catch(() => ({}));
    setPriceBusy(false);
    if (!r.ok) { setPriceMsg(j.error ?? "Couldn't save."); return; }
    dirty.current = false; setConfigured(true); mutatePricing(() => ({ configured: true, imageCardRupees: Number(price.imageCardRupees), videoGreetingRupees: Number(price.videoGreetingRupees), defaultUnlockRupees: Number(price.defaultUnlockRupees) })); toast("Studio prices saved. They apply to the next send or unlock.");
  };

  const [q, setQ] = useState(""), [query, setQuery] = useState("");
  const walletsUrl = `/api/admin/wallets${query ? `?q=${encodeURIComponent(query)}` : ""}`;
  const { data: wd, error: werr, mutate: mutateWallets, reload: reloadWallets } = useSwr<{ wallets: Row[] }>(walletsUrl);
  const rows: Row[] | null = wd ? wd.wallets ?? [] : werr ? [] : null, err = werr ?? "";
  const [adj, setAdj] = useState({ email: "", amount: "", note: "" }), [adjBusy, setAdjBusy] = useState(false), [adjMsg, setAdjMsg] = useState("");
  const adjust = async (e: React.FormEvent) => {
    e.preventDefault(); setAdjMsg(""); setAdjBusy(true);
    const email = adj.email.trim().toLowerCase(), delta = Math.round(Number(adj.amount) * 100);
    mutateWallets((d) => ({ wallets: (d?.wallets ?? []).map((w) => (w.email.toLowerCase() === email ? { ...w, balancePaise: Math.max(0, w.balancePaise + delta) } : w)) })); // optimistic: the row updates instantly
    const r = await fetch("/api/admin/wallets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: adj.email.trim(), amountRupees: Number(adj.amount), note: adj.note }) });
    const j = await r.json().catch(() => ({}));
    setAdjBusy(false);
    if (!r.ok) { setAdjMsg(j.error ?? "Couldn't adjust the wallet."); void reloadWallets().catch(() => undefined); return; } // roll the optimistic change back to the server's truth
    toast(`Done. New balance ${formatPaise(j.balancePaise)}.`); setAdj((a) => ({ ...a, amount: "", note: "" })); void reloadWallets().catch(() => undefined);
  };

  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Studio Pricing &amp; Wallets</h1>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">Set what the Invitation &amp; Greeting Studio charges, and look after user wallets. Per-template Free / Premium switches and unlock prices live in <Link href="/admin/invitations" className="font-bold text-[#D12014] underline">Invitation Templates</Link> and <Link href="/admin/templates" className="font-bold text-[#D12014] underline">Company Templates</Link>.</p></div>

      <section className={card} aria-labelledby="pr-h">
        <h2 id="pr-h" className="mb-3 text-lg font-bold text-slate-900 dark:text-white">Studio pricing</h2>
        {!configured && <p role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">Run supabase/wallet.sql in the Supabase SQL editor first. Until then nothing is charged.</p>}
        <form onSubmit={savePrices} className="grid gap-3 sm:grid-cols-3">
          {([["imageCardRupees", "Image card dispatch (₹ per guest)"], ["videoGreetingRupees", "Video greeting dispatch (₹ per guest)"], ["defaultUnlockRupees", "Default premium unlock (₹, one-time)"]] as const).map(([k, label]) => (
            <div key={k}><label htmlFor={`pr-${k}`} className={lbl}>{label}</label><input id={`pr-${k}`} data-price={k} type="number" min={0} max={10000} step="0.5" className={field} value={price[k]} onChange={(e) => { dirty.current = true; setPrice({ ...price, [k]: e.target.value }); }} /></div>
          ))}
          <div className="flex flex-wrap items-center gap-3 sm:col-span-3"><button type="submit" disabled={priceBusy} className={btn}>{priceBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Save prices</button><span className="text-xs text-slate-600 dark:text-slate-300">Set a price to ₹0 to make that charge free.</span></div>
          {priceMsg && <p role="alert" className="text-sm font-semibold text-red-800 sm:col-span-3 dark:text-red-200">{priceMsg}</p>}
        </form>
      </section>

      <section className={card} aria-labelledby="ad-h">
        <h2 id="ad-h" className="mb-3 text-lg font-bold text-slate-900 dark:text-white">Credit or adjust a wallet</h2>
        <form onSubmit={adjust} className="grid gap-3 sm:grid-cols-[1.4fr_0.7fr_1.4fr_auto] sm:items-end">
          <div><label htmlFor="ad-email" className={lbl}>User email</label><input id="ad-email" type="email" required className={field} value={adj.email} onChange={(e) => setAdj({ ...adj, email: e.target.value })} placeholder="name@example.com" /></div>
          <div><label htmlFor="ad-amt" className={lbl}>Amount (₹)</label><input id="ad-amt" type="number" step="0.5" required className={field} value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} placeholder="500 or -50" /></div>
          <div><label htmlFor="ad-note" className={lbl}>Note</label><input id="ad-note" required minLength={3} maxLength={200} className={field} value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} placeholder="Why (shown in their passbook)" /></div>
          <button type="submit" disabled={adjBusy} className={btn}>{adjBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Apply</button>
        </form>
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Positive amounts add credit, negative amounts deduct (never below zero). Every change is recorded in the user&apos;s passbook.</p>
        {adjMsg && <p role="alert" className="mt-2 text-sm font-semibold text-red-800 dark:text-red-200">{adjMsg}</p>}
      </section>

      <section className={card} aria-labelledby="wl-h">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 id="wl-h" className="text-lg font-bold text-slate-900 dark:text-white">User wallets</h2>
          <form onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }} className="relative w-full sm:w-72"><label className="sr-only" htmlFor="wl-q">Search by email</label><Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" /><input id="wl-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by email, press Enter" className={`${field} pl-9`} /></form>
        </div>
        {err && <p role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">{err}</p>}
        {rows === null ? <Loader2 className="h-5 w-5 animate-spin text-slate-500" aria-label="Loading" /> : rows.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">{q ? "No matching users." : "No wallets yet. They appear after a user's first top-up."}</p> : (
          <div className="relative overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full min-w-[480px] text-sm"><thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:bg-white/5 dark:text-slate-300"><tr><th className="px-3 py-2">User</th><th className="px-3 py-2 text-right">Balance</th><th className="px-3 py-2">Last activity</th><th className="px-3 py-2"><span className="sr-only">Action</span></th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.userId} className="border-t border-slate-200 dark:border-slate-700"><td className="px-3 py-2"><p className="font-semibold text-slate-900 dark:text-white">{r.email || "(no email)"}</p><p className="font-mono text-[10px] text-slate-500">{r.userId}</p></td>
                  <td className="px-3 py-2 text-right font-bold tabular-nums text-slate-900 dark:text-white">{formatPaise(r.balancePaise)}</td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap text-slate-600 dark:text-slate-300">{r.updatedAt ? when.format(new Date(r.updatedAt)) : "–"}</td>
                  <td className="px-3 py-2 text-right"><button type="button" onClick={() => { setAdj((a) => ({ ...a, email: r.email })); document.getElementById("ad-amt")?.focus(); }} className="min-h-11 rounded-md border border-slate-300 px-3 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/5">Adjust</button></td></tr>))}</tbody></table>
          </div>
        )}
      </section>
    </div>
  );
}
