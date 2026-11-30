"use client";

import { ArrowDownLeft, ArrowUpRight, Loader2, RotateCcw, Wallet } from "lucide-react";
import { useState } from "react";
import { useToast } from "@/components/ui/toast";
import { CATEGORY_LABEL, formatPaise, notifyWalletChanged, TOPUP_MAX_RUPEES, TOPUP_MIN_RUPEES, TOPUP_PACKS_RUPEES, type WalletTx } from "@/lib/wallet-shared";
import { cn } from "@/lib/utils";
import { useWallet } from "./use-wallet";

const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" });
const BADGE: Record<WalletTx["type"], { label: string; cls: string; Icon: typeof ArrowUpRight }> = {
  credit: { label: "Credit", cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200", Icon: ArrowDownLeft },
  debit: { label: "Debit", cls: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200", Icon: ArrowUpRight },
  refund: { label: "Refund", cls: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200", Icon: RotateCcw },
};
const card = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-700 dark:bg-slate-900";

/** /wallet: balance, quick recharge, what things cost, and the passbook. */
export function WalletDashboard() {
  const toast = useToast();
  const { data, error, ready, reload } = useWallet(15);
  const [custom, setCustom] = useState(""), [busy, setBusy] = useState<number | null>(null), [msg, setMsg] = useState("");
  const [more, setMore] = useState<WalletTx[]>([]), [next, setNext] = useState<number | null | undefined>(undefined), [loadingMore, setLoadingMore] = useState(false);
  const list = data ? [...data.transactions, ...more] : [];
  const nextPage = next === undefined ? data?.nextPage ?? null : next;

  const topup = async (rupees: number) => {
    setMsg(""); setBusy(rupees);
    try {
      const res = await fetch("/api/wallet/topup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountRupees: rupees }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) { setMsg(j.error ?? "Couldn't add the money."); return; }
      toast(`${formatPaise(rupees * 100)} added to your wallet.`); setMore([]); setNext(undefined); setCustom(""); notifyWalletChanged();
    } catch { setMsg("Couldn't reach the server."); }
    finally { setBusy(null); }
  };
  const customRupees = Math.floor(Number(custom));
  const customOk = custom.trim() !== "" && Number.isFinite(customRupees) && customRupees >= TOPUP_MIN_RUPEES && customRupees <= TOPUP_MAX_RUPEES;
  const loadMore = async () => {
    if (nextPage == null) return; setLoadingMore(true);
    const j = await reload(nextPage); if (j) { setMore((m) => [...m, ...j.transactions]); setNext(j.nextPage); }
    setLoadingMore(false);
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div>
        <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white"><Wallet className="h-7 w-7 text-[#D12014]" aria-hidden="true" /> Wallet</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Pay for WhatsApp card and video sends, premium template unlocks and newspaper ads from one balance.</p>
      </div>

      {!ready ? <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading your wallet…</p> : error || !data ? (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">{error ?? "Couldn't load your wallet."}</p>
      ) : (
        <>
          <section className={cn(card, "reveal-up")} aria-label="Balance and top-up">
            <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
              <div><p className="text-xs font-bold tracking-wide text-slate-500 uppercase">Available balance</p><p data-wallet-balance className="text-5xl font-black tracking-tight text-slate-900 tabular-nums dark:text-white">{formatPaise(data.balancePaise)}</p></div>
              <div>
                <p className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-100">Add money</p>
                <div className="flex flex-wrap gap-2">
                  {TOPUP_PACKS_RUPEES.map((r) => (
                    <button key={r} type="button" onClick={() => void topup(r)} disabled={busy !== null || !data.demoTopup} data-pack={r} className="btn-fx inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-[#D12014] px-4 text-sm font-extrabold text-white hover:bg-[#A91400] disabled:opacity-50">
                      {busy === r && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}+ {formatPaise(r * 100)}
                    </button>
                  ))}
                </div>
                <form onSubmit={(e) => { e.preventDefault(); if (customOk) void topup(customRupees); }} className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="sr-only" htmlFor="w-custom">Custom amount in rupees</label>
                  <div className="relative"><span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-bold text-slate-500">₹</span>
                    <input id="w-custom" inputMode="numeric" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Other amount" disabled={!data.demoTopup} className="h-11 w-40 rounded-lg border border-slate-300 bg-white pr-3 pl-7 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" /></div>
                  <button type="submit" disabled={!customOk || busy !== null || !data.demoTopup} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/5">Add</button>
                  <span className="text-xs text-slate-500">₹{TOPUP_MIN_RUPEES} to ₹{TOPUP_MAX_RUPEES.toLocaleString("en-IN")}</span>
                </form>
                {!data.demoTopup && <p role="status" className="mt-2 text-xs font-semibold text-amber-800 dark:text-amber-200">Online top-ups aren&apos;t connected yet. Contact support to add credit.</p>}
                {data.demoTopup && <p className="mt-2 text-[11px] text-slate-500">Demo credit: no real payment is taken yet. The payment gateway plugs in here.</p>}
                {msg && <p role="alert" className="mt-2 text-sm font-semibold text-red-800 dark:text-red-200">{msg}</p>}
              </div>
            </div>
          </section>

          <section className={cn(card, "reveal-up")} style={{ "--i": 1 } as React.CSSProperties} aria-label="Prices">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">What things cost</h2>
            <dl className="grid gap-3 sm:grid-cols-3">
              {[["Image card", `${formatPaise(data.pricing.imagePaise)} / guest`], ["Video greeting", `${formatPaise(data.pricing.videoPaise)} / guest`], ["Premium template", `${formatPaise(data.pricing.defaultUnlockPaise)} one-time`]].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 p-3 dark:bg-white/5"><dt className="text-xs font-bold text-slate-500 uppercase">{k}</dt><dd className="text-lg font-extrabold text-slate-900 dark:text-white">{v}</dd></div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-slate-500">Failed sends are refunded automatically. Your own uploaded cards and videos are free to use. Newspaper ads can be paid from the wallet at checkout.</p>
          </section>

          <section className={cn(card, "reveal-up")} style={{ "--i": 2 } as React.CSSProperties} aria-label="Passbook">
            <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">Passbook</h2>
            {list.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">No transactions yet. Add money to get started.</p> : (
              <>
                <table className="hidden w-full text-sm sm:table">
                  <thead className="text-left text-[11px] font-bold tracking-wide text-slate-500 uppercase"><tr><th className="py-2">When</th><th>Details</th><th>Type</th><th className="text-right">Amount</th><th className="text-right">Balance</th></tr></thead>
                  <tbody>
                    {list.map((t) => { const b = BADGE[t.type], neg = t.type === "debit"; return (
                      <tr key={t.id} className="border-t border-slate-200 align-top dark:border-slate-700">
                        <td className="py-2 pr-3 text-xs whitespace-nowrap text-slate-700 dark:text-slate-200">{when.format(new Date(t.createdAt))}</td>
                        <td className="py-2 pr-3"><p className="font-semibold text-slate-900 dark:text-white">{CATEGORY_LABEL[t.category]}</p><p className="text-xs text-slate-600 dark:text-slate-300">{t.description}</p></td>
                        <td className="py-2 pr-3"><span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold", b.cls)}><b.Icon className="h-3 w-3" aria-hidden="true" />{b.label}</span></td>
                        <td className={cn("py-2 text-right font-bold tabular-nums", neg ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300")}>{neg ? "−" : "+"}{formatPaise(t.amountPaise)}</td>
                        <td className="py-2 text-right tabular-nums text-slate-700 dark:text-slate-200">{formatPaise(t.balanceAfterPaise)}</td>
                      </tr>); })}
                  </tbody>
                </table>
                <ul className="space-y-2 sm:hidden">
                  {list.map((t) => { const b = BADGE[t.type], neg = t.type === "debit"; return (
                    <li key={t.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                      <div className="flex items-start justify-between gap-2"><div><p className="text-sm font-semibold text-slate-900 dark:text-white">{CATEGORY_LABEL[t.category]}</p><p className="text-xs text-slate-600 dark:text-slate-300">{t.description}</p></div>
                        <p className={cn("text-sm font-bold tabular-nums", neg ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300")}>{neg ? "−" : "+"}{formatPaise(t.amountPaise)}</p></div>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300"><span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold", b.cls)}>{b.label}</span><span>{when.format(new Date(t.createdAt))} · bal {formatPaise(t.balanceAfterPaise)}</span></div>
                    </li>); })}
                </ul>
                {nextPage != null && <div className="mt-3 text-center"><button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-4 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/5">{loadingMore && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Load more</button></div>}
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
