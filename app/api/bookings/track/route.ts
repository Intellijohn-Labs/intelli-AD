import { NextResponse } from "next/server";
import { z } from "zod";
import { limited } from "@/lib/wallet-api";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
const body = z.object({
  bookingRef: z.string().trim().toUpperCase().regex(/^INT-\d{4}-\d{6}$/, "A booking ID looks like INT-2026-123456."),
  contact: z.string().trim().min(5, "Enter the mobile number or email you used when booking.").max(120),
});
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });
const last10 = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);

/**
 * Track Booking for direct customers: a booking is shown only when the Booking ID AND the mobile number or email entered at checkout both match.
 * Wrong ID, wrong contact and unknown ID all give the same answer (so IDs can't be probed), and only status-level details come back: no name, address or GSTIN.
 */
export async function POST(req: Request) {
  const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return fail(403, "Forbidden origin."); }
  const user = await getSessionUser(), admin = createAdminClient();
  if (!user) return fail(401, "Sign in to track a booking.");
  if (!admin) return fail(503, "SUPABASE_SERVICE_ROLE_KEY isn't set on the server.");
  if (limited(`track:${user.id}`, 10, 600_000)) return fail(429, "Too many lookups. Please wait a few minutes and try again.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const { bookingRef, contact } = parsed.data;
  const { data, error } = await admin.from("bookings").select("booking_ref, created_at, ad_type, category, publication, release_date, insertion_dates, status, pricing, customer_details").eq("booking_ref", bookingRef).maybeSingle();
  if (error) { console.error("[bookings/track]", error.message); return fail(503, "We couldn't look that up right now. Please try again."); }
  const cd = ((data as { customer_details?: Record<string, unknown> } | null)?.customer_details ?? {}) as Record<string, unknown>;
  const byEmail = contact.includes("@");
  const match = !!data && (byEmail ? String(cd.email ?? "").trim().toLowerCase() === contact.toLowerCase() : contact.replace(/\D/g, "").length >= 10 && last10(cd.mobile) === last10(contact));
  if (!data || !match) return fail(404, "No booking found for that Booking ID and mobile number / email. Check both and try again.");
  const r = data as { booking_ref: string; created_at: string; ad_type: string; category: string | null; publication: string; release_date: string | null; insertion_dates: string[] | null; status: string; pricing: { total?: number } | null };
  const ao = cd.agencyOffer as { net?: number } | undefined;
  return NextResponse.json({ booking: { bookingRef: r.booking_ref, createdAt: r.created_at, adType: r.ad_type, category: r.category, publication: r.publication, releaseDate: r.release_date, insertionDates: r.insertion_dates ?? [], status: r.status, total: Number(r.pricing?.total ?? 0), net: ao?.net ?? null, paidWith: typeof cd.paidWith === "string" ? cd.paidWith : null, dispatched: !!(cd.dispatch as { sentAt?: string } | undefined)?.sentAt, paymentCheck: (cd.manualPayment as { status?: string } | undefined)?.status ?? null, paymentNote: (cd.manualPayment as { note?: string } | undefined)?.note ?? null } }, { headers: NO_STORE });
}
