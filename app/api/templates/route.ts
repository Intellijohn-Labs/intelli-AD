import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { PublicTemplate } from "@/lib/custom-templates";
import { studioPricing } from "@/lib/studio-pricing";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };
/** Public read-heavy list: the CDN may serve it for 5 s and refresh in the background for 30 s, so repeat visits and tab switches are instant while admin changes still show up within seconds. */
const SWR = { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=30" };

/** Public: the active company templates for the client studio. Never fails the studio: a missing table / key just returns an empty list. */
export async function GET() {
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ templates: [] satisfies PublicTemplate[] }, { headers: NO_STORE });
  const cols = "id, title, description, kind, category, media_type, media_url, default_greeting_format, created_at";
  let { data, error } = (await admin.from("custom_templates").select(`${cols}, premium, unlock_price_paise`).eq("is_active", true).order("created_at", { ascending: false }).limit(500)) as { data: unknown[] | null; error: { message: string } | null };
  if (error && /premium|unlock_price/.test(error.message)) ({ data, error } = (await admin.from("custom_templates").select(cols).eq("is_active", true).order("created_at", { ascending: false }).limit(500)) as { data: unknown[] | null; error: { message: string } | null }); // wallet SQL not run yet
  if (error) {
    console.error("[templates] read failed:", error.message);
    return NextResponse.json({ templates: [] satisfies PublicTemplate[] }, { headers: NO_STORE });
  }
  const pricing = await studioPricing(admin);
  const out = ((data ?? []) as (PublicTemplate & { premium?: boolean; unlock_price_paise?: number | null })[]).map((t) => {
    const price = t.unlock_price_paise ?? pricing.defaultUnlockPaise;
    return { ...t, premium: pricing.configured && !!t.premium && price > 0, unlock_price_paise: price };
  });
  return NextResponse.json({ templates: out as PublicTemplate[] }, { headers: SWR });
}
