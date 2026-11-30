import { NextResponse } from "next/server";
import { getTemplateStatuses } from "@/lib/invitation-template-status";
import { builtInPremium, studioPricing } from "@/lib/studio-pricing";
import { createAdminClient } from "@/lib/supabase/admin";
import { TEMPLATES } from "@/lib/wedding";

export const dynamic = "force-dynamic";

/** Public: the studio asks which templates to hide, and which are premium (id -> unlock price in paise). */
export async function GET() {
  const { disabled, deleted } = await getTemplateStatuses();
  let premium: Record<string, number> = {};
  try { const admin = createAdminClient(); if (admin) { const p = await studioPricing(admin); if (p.configured) premium = await builtInPremium(admin, TEMPLATES, p); } } catch { /* the studio works without prices */ }
  return NextResponse.json({ disabled, deleted, premium }, { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=60" } });
}
