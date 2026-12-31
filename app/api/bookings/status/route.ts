import { NextResponse } from "next/server";
import { z } from "zod";
import { NO_STORE } from "@/lib/custom-templates-server";
import type { ManualPayment } from "@/lib/manual-payment";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const ref = z.string().regex(/^INT-\d{4}-\d{6}$/);

/**
 * Live status for the confirmation screen: the booking status plus the manual-payment verification state and the admin's note.
 * Only the account that submitted the payment proof can read it (customer_details.manualPayment.submittedBy), and only status-level data comes back.
 */
export async function GET(req: Request) {
	const user = await getSessionUser(), admin = createAdminClient();
	if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
	if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY isn't set on the server." }, { status: 503, headers: NO_STORE });
	const parsed = ref.safeParse(new URL(req.url).searchParams.get("ref"));
	if (!parsed.success) return NextResponse.json({ error: "Bad booking reference." }, { status: 400, headers: NO_STORE });
	const { data, error } = await admin.from("bookings").select("status, customer_details").eq("booking_ref", parsed.data).maybeSingle();
	if (error) return NextResponse.json({ error: "Couldn't read the booking." }, { status: 503, headers: NO_STORE });
	const mp = (data?.customer_details as { manualPayment?: ManualPayment } | null | undefined)?.manualPayment;
	if (!data || !mp || mp.submittedBy !== user.id) return NextResponse.json({ error: "Not found." }, { status: 404, headers: NO_STORE });
	return NextResponse.json({ status: data.status, paymentStatus: mp.status, note: mp.note ?? null }, { headers: NO_STORE });
}
