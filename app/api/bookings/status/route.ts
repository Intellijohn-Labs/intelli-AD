import { NextResponse } from "next/server";
import { z } from "zod";
import { NO_STORE } from "@/lib/custom-templates-server";
import type { Dispatch } from "@/lib/dispatch";
import type { ManualPayment } from "@/lib/manual-payment";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const ref = z.string().regex(/^INT-\d{4}-\d{6}$/);

/**
 * Live status for the confirmation screen: the booking status plus the manual-payment verification state and the admin's note.
 * Only the account that made the booking can read it (customer_details.userId, or the proof's submittedBy), and only status-level data comes back.
 */
export async function GET(req: Request) {
	const user = await getSessionUser(), admin = createAdminClient();
	if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
	if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY isn't set on the server." }, { status: 503, headers: NO_STORE });
	const parsed = ref.safeParse(new URL(req.url).searchParams.get("ref"));
	if (!parsed.success) return NextResponse.json({ error: "Bad booking reference." }, { status: 400, headers: NO_STORE });
	const { data, error } = await admin.from("bookings").select("status, customer_details").eq("booking_ref", parsed.data).maybeSingle();
	if (error) return NextResponse.json({ error: "Couldn't read the booking." }, { status: 503, headers: NO_STORE });
	const cd = data?.customer_details as { manualPayment?: ManualPayment; userId?: string; dispatch?: Dispatch } | null | undefined, mp = cd?.manualPayment;
	// The account that paid the proof, or the one the booking was stamped with at checkout.
	if (!data || !(mp?.submittedBy === user.id || cd?.userId === user.id)) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
	return NextResponse.json({ status: data.status, paymentStatus: mp?.status ?? null, note: mp?.note ?? null, dispatched: !!cd?.dispatch }, { headers: NO_STORE });
}
