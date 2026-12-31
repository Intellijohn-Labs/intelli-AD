import type { Metadata } from "next";
import { ProofCountSync } from "@/components/admin/proof-count-sync";
import { BookingPaymentReview } from "@/components/admin/booking-payment-review";
import type { AdPdfRef } from "@/lib/ad-pdf-shared";
import type { ManualPayment } from "@/lib/manual-payment";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Bookings" };

interface Row { ad_text?: string | null; artwork_url?: string | null; agency_offer_percent?: number | string | null; agency_discount_amount?: number | string | null; final_payable_amount?: number | string | null; booking_ref: string; created_at: string; ad_type: string; category: string; publication: string; status: string; pricing: { total?: number } | null; enhancements: { tint?: boolean; tintColor?: string; tintHex?: string } | null; customer_details: { name?: string } | null }

/** Latest bookings. Read with the service-role key on the server (the public key can't read bookings); the admin layout has already verified the session. */
export default async function BookingsPage() {
  const admin = createAdminClient();
  const cols = "booking_ref, created_at, ad_type, category, publication, status, pricing, enhancements, customer_details, ad_text, artwork_url";
  type Res = { data: unknown[] | null; error: { message: string } | null };
  let res: Res | null = admin ? ((await admin.from("bookings").select(`${cols}, agency_offer_percent, agency_discount_amount, final_payable_amount`).order("created_at", { ascending: false }).limit(100)) as Res) : null;
  if (admin && res?.error && /agency_|final_payable/.test(res.error.message)) res = (await admin.from("bookings").select(cols).order("created_at", { ascending: false }).limit(100)) as Res; // agencies.sql not run yet
  const { data, error } = res ?? { data: null, error: { message: "SUPABASE_SERVICE_ROLE_KEY isn't set on the server." } };
  const rows = (data ?? []) as Row[];
  return (
    <div>
      <ProofCountSync />
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">Bookings</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">The 100 most recent bookings.</p>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">Couldn&apos;t load bookings: {error.message}</p>}
      <div className="mt-4 overflow-auto rounded-lg border border-slate-200 bg-white dark:border-slate-700">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-slate-100 text-xs text-slate-700"><tr>{["Reference", "Date", "Customer", "Publication", "Type", "Total (₹)", "Agency offer", "Net payable (₹)", "Status", "Payment proof"].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>
            {!rows.length && !error && <tr><td colSpan={10} className="px-3 py-6 text-center text-slate-500">No bookings yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r.booking_ref} className="border-t border-slate-200 dark:border-slate-700">
                <td className="px-3 py-2 font-mono text-xs">{r.booking_ref}</td>
                <td className="px-3 py-2 whitespace-nowrap">{new Date(r.created_at).toLocaleDateString("en-IN")}</td>
                <td className="px-3 py-2">{r.customer_details?.name ?? "—"}</td>
                <td className="px-3 py-2">{r.publication}</td>
                <td className="px-3 py-2">{r.ad_type} · {r.category}{r.enhancements?.tint && r.enhancements.tintHex && <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-slate-200 px-1.5 py-0.5 text-[11px]" title="Requested background tint"><span className="h-2.5 w-2.5 rounded-full border border-black/20" style={{ backgroundColor: r.enhancements.tintHex }} aria-hidden="true" />tint {r.enhancements.tintColor}</span>}</td>
                <td className="px-3 py-2">{r.pricing?.total?.toLocaleString("en-IN") ?? "—"}</td>
                <td className="px-3 py-2 whitespace-nowrap" data-offer-cell>{r.agency_offer_percent != null ? <span className="font-semibold text-emerald-700 dark:text-emerald-300">−{Number(r.agency_offer_percent)}% (−₹{Number(r.agency_discount_amount ?? 0).toLocaleString("en-IN")})</span> : "—"}</td>
                <td className="px-3 py-2 font-semibold">{r.final_payable_amount != null ? Number(r.final_payable_amount).toLocaleString("en-IN") : r.pricing?.total?.toLocaleString("en-IN") ?? "—"}</td>
                <td className="px-3 py-2">{r.status === "confirmed" ? "Confirmed" : "Pending payment"}</td>
                <td className="px-3 py-2">{(() => { const cd = r.customer_details as { manualPayment?: ManualPayment; adPdf?: AdPdfRef } | null, mp = cd?.manualPayment, pdf = cd?.adPdf?.url ?? null; return mp ? <BookingPaymentReview b={{ adPdfUrl: pdf, ref: r.booking_ref, adText: r.ad_text ?? null, artworkUrl: r.artwork_url ?? null, publication: r.publication, adType: r.ad_type, category: r.category, customer: String(r.customer_details?.name ?? "—"), payment: mp }} /> : pdf ? <a href={pdf} target="_blank" rel="noreferrer" className="text-xs font-bold text-blue-700 underline">Ad PDF</a> : <span className="text-slate-400">—</span>; })()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
