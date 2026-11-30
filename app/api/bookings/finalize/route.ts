import { NextResponse } from "next/server";
import { z } from "zod";
import { priceBooking, offerColumns } from "@/lib/booking-offer";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const body = z.object({ bookingRef: z.string().regex(/^INT-\d{4}-\d{6}$/, "Bad booking reference.") });
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

/**
 * Stamps a freshly saved booking with the server-computed bill: gross (the booking's stored total), the signed-in agency account's own offer %, the
 * discount and the net payable. Nothing here comes from the browser except the booking reference. A non-agency simply gets no offer (applied:false).
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return fail(403, "Forbidden origin."); }
  const user = await getSessionUser(), admin = createAdminClient();
  if (!user) return fail(401, "Sign in to continue.");
  if (!admin) return fail(503, "SUPABASE_SERVICE_ROLE_KEY isn't set on the server.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const priced = await priceBooking(admin, user, parsed.data.bookingRef);
  if (!priced) return fail(404, "We couldn't find that booking.");
  const { booking, price } = priced;
  if (booking.status === "confirmed" && booking.agency_id && booking.agency_id !== price.agencyId) return fail(409, "This booking was already billed to another account.");
  if (!price.agencyId) return NextResponse.json({ ...price }, { headers: NO_STORE });
  const { error } = await admin.from("bookings").update({ ...offerColumns(price), customer_details: { ...(booking.customer_details ?? {}), agencyOffer: { agencyId: price.agencyId, percent: price.percent, discount: price.discount, net: price.net } } }).eq("booking_ref", booking.booking_ref);
  if (error) { console.error("[bookings/finalize]", error.message); return fail(503, "Couldn't record the agency offer. Run supabase/agencies.sql in the Supabase SQL editor."); }
  return NextResponse.json({ ...price }, { headers: NO_STORE });
}
