import { NextResponse } from "next/server";
import { z } from "zod";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { NO_STORE } from "@/lib/custom-templates-server";
import { MP_PROOF_MAX_BYTES } from "@/lib/manual-payment";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "application/pdf": "pdf" };
const body = z.object({ contentType: z.string().refine((t) => t in EXT, "Attach a PNG, JPG, WEBP or PDF."), size: z.number().int().positive().max(MP_PROOF_MAX_BYTES, "The payment proof can be up to 5 MB.") });

/** Signed-in customers: a one-time signed upload URL for a payment screenshot (booking-payments/ in the template bucket, same pattern as newspaper requests). */
export async function POST(req: Request) {
	const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
	if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return NextResponse.json({ error: "Forbidden origin." }, { status: 403, headers: NO_STORE }); }
	const user = await getSessionUser();
	if (!user) return NextResponse.json({ error: "Sign in to upload your payment proof." }, { status: 401, headers: NO_STORE });
	const parsed = body.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400, headers: NO_STORE });
	const admin = createAdminClient();
	if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY isn't set on the server." }, { status: 503, headers: NO_STORE });
	const path = `booking-payments/${crypto.randomUUID()}.${EXT[parsed.data.contentType]}`;
	const { data, error } = await admin.storage.from(TEMPLATE_BUCKET).createSignedUploadUrl(path);
	if (error || !data) { console.error("[bookings/payment-proof/upload-url]", error?.message); return NextResponse.json({ error: "Couldn't prepare the upload." }, { status: 502, headers: NO_STORE }); }
	return NextResponse.json({ path, token: data.token }, { headers: NO_STORE });
}
