"use client";

import { Loader2, Search } from "lucide-react";
import { useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { useSwr } from "@/lib/swr-lite";
import { formatINR } from "@/lib/utils";
import { notifyWalletChanged } from "@/lib/wallet-shared";

interface Row { booking_ref: string; created_at: string; ad_type: string; category: string; publication: string; release_date: string | null; status: string; gross_amount: number | string | null; agency_offer_percent: number | string | null; agency_discount_amount: number | string | null; final_payable_amount: number | string | null }
const num = (v: number | string | null) => (v == null ? null : Number(v));

const statusLabel = (st: string, check?: string | null, sent?: boolean) => (st === "confirmed" ? (sent ? "Scheduled for print" : "Confirmed") : check === "pending_verification" ? "Verification Pending" : check === "rejected" ? "Payment Rejected" : "Payment Pending");
interface Found { bookingRef: string; createdAt: string; adType: string; category: string | null; publication: string; releaseDate: string | null; insertionDates: string[]; status: string; total: number; net: number | null; paidWith: string | null; dispatched?: boolean; paymentCheck?: string | null; paymentNote?: string | null }

/** Look up one booking by Booking ID + the mobile number or email used at checkout (any signed-in customer). */
function Lookup() {
  const [ref, setRef] = useState(""), [contact, setContact] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [found, setFound] = useState<Found | null>(null), [paying, setPaying] = useState(false);
  const search = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setFound(null); setBusy(true);
    try {
      const r = await fetch("/api/bookings/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingRef: ref, contact }) });
      const j = (await r.json().catch(() => ({}))) as { booking?: Found; error?: string };
      if (r.ok && j.booking) setFound(j.booking); else setErr(j.error ?? "We couldn't look that up. Please try again.");
    } catch { setErr("Network error. Please try again."); }
    setBusy(false);
  };
  const pay = async () => {
    if (!found) return; setPaying(true); setErr(null);
    try {
      const r = await fetch("/api/wallet/pay", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingRef: found.bookingRef }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (r.ok) { setFound({ ...found, status: "confirmed", paidWith: "wallet" }); notifyWalletChanged(); } else setErr(j.error ?? "We couldn't take the payment from your wallet.");
    } catch { setErr("Network error. Please try again."); }
    setPaying(false);
  };
  const input = "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800";
  return (
    <section aria-labelledby="track-h" className="mt-5 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-700 dark:bg-zinc-900" data-track-lookup>
      <h2 id="track-h" className="text-lg font-bold">Find your booking</h2>
      <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-300">Enter your Booking ID (like INT-2026-123456) and the mobile number or email you gave when booking.</p>
      <form onSubmit={search} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Booking ID" aria-label="Booking ID" autoCapitalize="characters" required className={input} />
        <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Mobile number or email" aria-label="Mobile number or email used at checkout" required className={input} />
        <button type="submit" disabled={busy} className="inline-flex items-center justify-center gap-2 rounded-lg bg-navy-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />} Track</button>
      </form>
      {err && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm font-medium text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200">{err}</p>}
      {found && (
        <div className="mt-4 rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-700" data-track-result>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-mono text-xs font-bold">{found.bookingRef}</p><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${found.status === "confirmed" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{statusLabel(found.status, found.paymentCheck, found.dispatched)}</span></div>
          <p className="mt-1 font-semibold">{found.publication}</p>
          <p className="text-xs text-zinc-600 dark:text-zinc-300">{found.adType}{found.category ? ` · ${found.category}` : ""}</p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">Release: {(found.insertionDates.length ? found.insertionDates : found.releaseDate ? [found.releaseDate] : []).map((d) => new Date(d).toLocaleDateString("en-IN")).join(", ") || "-"} · Booked {new Date(found.createdAt).toLocaleDateString("en-IN")}</p>
          <p className="mt-2 font-bold">{found.status === "confirmed" ? "Paid" : "Amount due"}: {formatINR(found.net ?? found.total, { decimals: true })}{found.paidWith === "wallet" ? " (wallet)" : ""}</p>
          {found.status !== "confirmed" && (
            <div className="mt-3 rounded-lg bg-amber-50 p-3 dark:bg-amber-500/10"><p className="text-xs text-amber-900 dark:text-amber-200">{found.paymentCheck === "pending_verification" ? "We've received your payment proof and are verifying it. This page updates when you track again." : found.paymentCheck === "rejected" ? `Your payment proof was rejected${found.paymentNote ? `: ${found.paymentNote}` : "."} Book again or pay from your wallet.` : "This booking is not confirmed until it is paid."}</p>
              <button type="button" onClick={pay} disabled={paying} className="mt-2 inline-flex items-center gap-2 rounded-lg bg-navy-800 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">{paying && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />} Pay {formatINR(found.net ?? found.total, { decimals: true })} from wallet</button></div>
          )}
        </div>
      )}
    </section>
  );
}

/** Track Booking: anyone signed in can look up a booking by Booking ID + mobile/email; an approved agency also sees its full list with the offer the server recorded on each. */
export function MyBookings() {
  const { data, loading } = useSwr<{ bookings: Row[]; agency: boolean; agencyName?: string; error?: string }>("/api/bookings/mine", { maxAge: 10000 });
  const rows = data?.bookings ?? [];
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="font-headline text-3xl font-black">Track Booking</h1>
      <Lookup />
      {(loading || data?.agency || data?.error) && <h2 className="mt-8 text-lg font-bold">{data?.agencyName ? `${data.agencyName}: all bookings` : "Your agency bookings"}</h2>}
      {loading ? <p className="mt-6 flex items-center gap-2 text-sm text-zinc-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading your bookings…</p>
        : data?.error ? <p role="alert" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">{data.error}</p>
        : rows.length === 0 ? (
          <div className="mt-4 text-center">{data?.agency && <p className="mt-3 text-zinc-600">No billed bookings yet.</p>}<ButtonLink href="/book" className="mt-6">Book an ad</ButtonLink></div>
        ) : (
          <ul className="mt-5 space-y-3" data-my-bookings>
            {rows.map((b) => {
              const off = num(b.agency_offer_percent), disc = num(b.agency_discount_amount), gross = num(b.gross_amount), net = num(b.final_payable_amount);
              return (
                <li key={b.booking_ref} className="rounded-xl border border-zinc-200 bg-white p-4 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-mono text-xs font-bold">{b.booking_ref}</p><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${b.status === "confirmed" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{statusLabel(b.status)}</span></div>
                  <p className="mt-1 font-semibold">{b.publication}</p>
                  <p className="text-xs text-zinc-600 dark:text-zinc-300">{b.ad_type} · {b.category}{b.release_date ? ` · ${new Date(b.release_date).toLocaleDateString("en-IN")}` : ""}</p>
                  {gross != null && net != null && (
                    <dl className="mt-3 space-y-0.5 border-t border-zinc-200 pt-2 dark:border-zinc-700">
                      <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{formatINR(gross, { decimals: true })}</dd></div>
                      {off != null && disc != null && <div className="flex justify-between font-semibold text-emerald-700 dark:text-emerald-300"><dt>Agency offer (−{off}%)</dt><dd className="tabular-nums">−{formatINR(disc, { decimals: true })}</dd></div>}
                      <div className="flex justify-between font-bold"><dt>Net payable</dt><dd className="tabular-nums">{formatINR(net, { decimals: true })}</dd></div>
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
