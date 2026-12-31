import { NextResponse } from "next/server";
import { z } from "zod";
import { requestPdfPath } from "@/lib/ad-pdf-shared";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { NO_STORE } from "@/lib/custom-templates-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const body = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("booking"), ref: z.string().regex(/^INT-\d{4}-\d{6}$/) }),
	z.object({ kind: z.literal("request"), ref: z.string().uuid() }),
]);
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** Signed-in users: a one-time signed upload URL for the Release Order / Ad Content PDF of a booking they just made, or of their own newspaper request. */
export async function POST(req: Request) {
	const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
	if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return fail(403, "Forbidden origin."); }
	const user = await getSessionUser(), admin = createAdminClient();
	if (!user) return fail(401, "Sign in first.");
	if (!admin) return fail(503, "SUPABASE_SERVICE_ROLE_KEY isn't set on the server.");
	const parsed = body.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return fail(400, "Invalid request.");
	const { kind, ref } = parsed.data;
	let path: string;
	if (kind === "booking") {
		const b = await admin.from("bookings").select("booking_ref").eq("booking_ref", ref).maybeSingle();
		if (b.error || !b.data) return fail(404, "Booking not found.");
		path = `booking-pdfs/${crypto.randomUUID()}.pdf`;
	} else {
		const r = await admin.from("newspaper_ad_requests").select("submitted_by_user_id").eq("id", ref).maybeSingle();
		if (r.error || !r.data) return fail(404, "Request not found.");
		if (r.data.submitted_by_user_id !== user.id) return fail(403, "Not authorised.");
		path = requestPdfPath(ref);
	}
	const { data, error } = await admin.storage.from(TEMPLATE_BUCKET).createSignedUploadUrl(path, { upsert: true });
	if (error || !data) { console.error("[ad-pdf/upload-url]", error?.message); return fail(502, "Couldn't prepare the upload."); }
	return NextResponse.json({ path, token: data.token }, { headers: NO_STORE });
}
