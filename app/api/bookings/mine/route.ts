import { NextResponse } from "next/server";
import { agencyFor } from "@/lib/agency-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

/** The signed-in agency's bookings with the bill the server recorded (gross, offer %, discount, net). Other accounts get an empty list. */
export async function GET() {
  const user = await getSessionUser(), admin = createAdminClient();
  if (!user || !admin) return NextResponse.json({ bookings: [], agency: false }, { headers: NO_STORE });
  const agency = await agencyFor(admin, user);
  if (!agency || agency.status !== "approved") return NextResponse.json({ bookings: [], agency: false }, { headers: NO_STORE });
  const { data, error } = await admin.from("bookings").select("booking_ref, created_at, ad_type, category, publication, release_date, status, gross_amount, agency_offer_percent, agency_discount_amount, final_payable_amount")
    .eq("agency_id", agency.id).order("created_at", { ascending: false }).limit(100);
  if (error) return NextResponse.json({ bookings: [], agency: true, error: "Run supabase/agencies.sql to see your billed bookings." }, { headers: NO_STORE });
  return NextResponse.json({ bookings: data ?? [], agency: true, agencyName: agency.agency_name }, { headers: NO_STORE });
}
