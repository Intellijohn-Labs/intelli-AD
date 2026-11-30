import { NextResponse } from "next/server";
import { offerFor } from "@/lib/agency-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

/** The signed-in user's agency status and live offer % (custom or default). Signed-out visitors and non-agencies get approved:false. */
export async function GET() {
  const user = await getSessionUser(), admin = createAdminClient();
  if (!user || !admin) return NextResponse.json({ approved: false, status: null, offerPercent: 0, agencyName: "", agencyId: null }, { headers: NO_STORE });
  return NextResponse.json(await offerFor(admin, user), { headers: NO_STORE });
}
