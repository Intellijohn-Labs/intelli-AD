import { NextResponse } from "next/server";
import { z } from "zod";
import { priceBooking } from "@/lib/booking-offer";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { NO_STORE } from "@/lib/custom-templates-server";
import { MP_PROOF_PATH, MP_REF_RE, type ManualPayment } from "@/lib/manual-payment";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const body = z.object({
	bookingRef: z.string().regex(/^INT-\d{4}-\d{6}$/, "Bad booking reference."),
	method: z.enum(["upi", "netbanking"]),
	transactionRef: z.string().trim().regex(MP_REF_RE, "Enter the UTR / transaction reference (6-40 letters, numbers, - _ /)."),
	proofPath: z.string().regex(MP_PROOF_PATH, "Upload the payment screenshot first."),
});
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

/**
 * Attaches a manual payment proof (UTR + screenshot) to a saved pending_payment booking and queues it for admin verification.
 * The amount is computed here (booking total less the signed-in account's agency offer), never taken from the browser.
 * Re-submitting is allowed until the admin verifies the payment (e.g. after a rejection).
 */
export async function POST(req: Request) {
	const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
	if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return fail(403, "Forbidden origin."); }
	const user = await getSessionUser(), admin = createAdminClient();
	if (!user) return fail(401, "Sign in to submit your payment proof.");
	if (!admin) return fail(503, "SUPABASE_SERVICE_ROLE_KEY isn't set on the server.");
	const parsed = body.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
	const { bookingRef, method, transactionRef, proofPath } = parsed.data;
	const priced = await priceBooking(admin, user, bookingRef);
	if (!priced) return fail(404, "We couldn't find that booking.");
	const { booking, price } = priced;
	if (booking.status === "confirmed") return fail(409, "This booking is already confirmed.");
	const prev = (booking.customer_details as { manualPayment?: ManualPayment } | null)?.manualPayment;
	if (prev?.status === "verified") return fail(409, "This payment was already verified.");
	if (!(price.net > 0)) return fail(400, "This booking has no payable amount.");
	const proofUrl = admin.storage.from(TEMPLATE_BUCKET).getPublicUrl(proofPath).data.publicUrl;
	const manualPayment: ManualPayment = { status: "pending_verification", method: method === "upi" ? "UPI" : "Bank Transfer / Net banking", amount: price.net, utr: transactionRef, proofPath, proofUrl, submittedAt: new Date().toISOString(), submittedBy: user.id };
	const { error } = await admin.from("bookings").update({ customer_details: { ...(booking.customer_details ?? {}), manualPayment } }).eq("booking_ref", bookingRef).eq("status", "pending_payment");
	if (error) { console.error("[bookings/payment-proof]", error.message); return fail(503, "Couldn't record your payment proof. Your booking is saved; please try again."); }
	return NextResponse.json({ ok: true, amount: price.net }, { headers: NO_STORE });
}
