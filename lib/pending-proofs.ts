import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Bookings whose UPI / bank-transfer payment proof is waiting for admin verification. Never throws: any error just means "0". */
export async function countPendingProofs(admin: SupabaseClient | null): Promise<number> {
	if (!admin) return 0;
	try {
		const r = await admin.from("bookings").select("booking_ref", { count: "exact", head: true }).eq("status", "pending_payment").eq("customer_details->manualPayment->>status", "pending_verification");
		return r.error ? 0 : (r.count ?? 0);
	} catch { return 0; }
}
