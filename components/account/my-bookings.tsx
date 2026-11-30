"use client";

import { Loader2 } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { useSwr } from "@/lib/swr-lite";
import { formatINR } from "@/lib/utils";

interface Row { booking_ref: string; created_at: string; ad_type: string; category: string; publication: string; release_date: string | null; status: string; gross_amount: number | string | null; agency_offer_percent: number | string | null; agency_discount_amount: number | string | null; final_payable_amount: number | string | null }
const num = (v: number | string | null) => (v == null ? null : Number(v));

/** My Bookings / Track Booking: an approved agency's billed bookings with the offer the server recorded on each. */
export function MyBookings() {
  const { data, loading } = useSwr<{ bookings: Row[]; agency: boolean; agencyName?: string; error?: string }>("/api/bookings/mine", { maxAge: 10000 });
  const rows = data?.bookings ?? [];
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-6">
      <h1 className="font-headline text-3xl font-black">My Bookings</h1>
      {loading ? <p className="mt-6 flex items-center gap-2 text-sm text-zinc-600"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading your bookings…</p>
        : data?.error ? <p role="alert" className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">{data.error}</p>
        : rows.length === 0 ? (
          <div className="mt-4 text-center"><p className="mt-3 text-zinc-600">{data?.agency ? "No billed bookings yet." : "Your confirmed Release Orders will appear here. You haven't booked any ads yet."}</p><ButtonLink href="/book" className="mt-6">Book an ad</ButtonLink></div>
        ) : (
          <ul className="mt-5 space-y-3" data-my-bookings>
            {rows.map((b) => {
              const off = num(b.agency_offer_percent), disc = num(b.agency_discount_amount), gross = num(b.gross_amount), net = num(b.final_payable_amount);
              return (
                <li key={b.booking_ref} className="rounded-xl border border-zinc-200 bg-white p-4 text-sm shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-mono text-xs font-bold">{b.booking_ref}</p><span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${b.status === "confirmed" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{b.status === "confirmed" ? "Confirmed" : "Pending payment"}</span></div>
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
