import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { offerFor } from "@/lib/agency-server";
import { applyOffer, type OfferBreakdown } from "@/lib/agency-shared";

export interface BookingPricing extends OfferBreakdown { agencyId: string | null; agencyName: string; applied: boolean }
export interface BookingRecord { booking_ref: string; status: string; pricing: { total?: number } | null; customer_details: Record<string, unknown> | null; agency_id?: string | null }

/** Reads a booking and prices it for this user on the server: gross = the total stored on the booking, offer % = the signed-in agency account's own percentage. */
export async function priceBooking(admin: SupabaseClient, user: Pick<User, "id" | "email">, ref: string): Promise<{ booking: BookingRecord; price: BookingPricing } | null> {
  const [{ data, error }, offer] = await Promise.all([
    admin.from("bookings").select("booking_ref, status, pricing, customer_details, agency_id").eq("booking_ref", ref).maybeSingle(),
    offerFor(admin, user),
  ]);
  if (error && /agency_id/.test(error.message)) { // agencies.sql not run: price without the offer
    const lean = await admin.from("bookings").select("booking_ref, status, pricing, customer_details").eq("booking_ref", ref).maybeSingle();
    if (!lean.data) return null;
    const b = lean.data as BookingRecord, o = applyOffer(Number(b.pricing?.total ?? 0), 0);
    return { booking: b, price: { ...o, agencyId: null, agencyName: "", applied: false } };
  }
  if (error || !data) return null;
  const booking = data as BookingRecord, o = applyOffer(Number(booking.pricing?.total ?? 0), offer.approved ? offer.offerPercent : 0);
  return { booking, price: { ...o, agencyId: offer.approved ? offer.agencyId : null, agencyName: offer.agencyName, applied: offer.approved && o.percent > 0 } };
}

/** Columns that record the applied offer on the bill. */
export const offerColumns = (p: BookingPricing) => ({ agency_id: p.agencyId, agency_offer_percent: p.agencyId ? p.percent : null, gross_amount: p.gross, agency_discount_amount: p.agencyId ? p.discount : null, final_payable_amount: p.net });
