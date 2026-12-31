import { NextResponse } from "next/server";
import { z } from "zod";
import { AD_PDF_BOOKING_PATH, type AdPdfRef } from "@/lib/ad-pdf-shared";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { NO_STORE } from "@/lib/custom-templates-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const body = z.object({ bookingRef: z.string().regex(/^INT-\d{4}-\d{6}$/), path: z.string().regex(AD_PDF_BOOKING_PATH) });
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** Records an uploaded Release Order PDF on its booking (customer_details.adPdf) so the admin panel can open it without regenerating it. */
export async function POST(req: Request) {
	const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
	if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return fail(403, "Forbidden origin."); }
	const user = await getSessionUser(), admin = createAdminClient();
	if (!user) return fail(401, "Sign in first.");
	if (!admin) return fail(503, "SUPABASE_SERVICE_ROLE_KEY isn't set on the server.");
	const parsed = body.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return fail(400, "Invalid request.");
	const { bookingRef, path } = parsed.data;
	const cur = await admin.from("bookings").select("customer_details").eq("booking_ref", bookingRef).maybeSingle();
	if (cur.error || !cur.data) return fail(404, "Booking not found.");
	const adPdf: AdPdfRef = { path, url: admin.storage.from(TEMPLATE_BUCKET).getPublicUrl(path).data.publicUrl, createdAt: new Date().toISOString() };
	const { error } = await admin.from("bookings").update({ customer_details: { ...(cur.data.customer_details ?? {}), adPdf } }).eq("booking_ref", bookingRef);
	if (error) { console.error("[ad-pdf/link]", error.message); return fail(503, "Couldn't link the PDF to the booking."); }
	return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
