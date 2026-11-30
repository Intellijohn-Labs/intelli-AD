import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_PRICING, type StudioPricing } from "@/lib/wallet-shared";
import { getTemplate } from "@/lib/wedding";

/**
 * The admin-set studio prices. If the pricing table doesn't exist yet (the wallet SQL hasn't been run) every charge is off (0), so existing
 * sending keeps working until the SQL is applied; once it is, the defaults (₹1 card, ₹2 video, ₹29 unlock) or the admin's values apply.
 */
export async function studioPricing(admin: SupabaseClient): Promise<StudioPricing & { configured: boolean }> {
  const { data, error } = await admin.from("studio_pricing_settings").select("image_card_paise, video_greeting_paise, default_premium_unlock_paise").eq("id", 1).maybeSingle();
  if (error) return { imagePaise: 0, videoPaise: 0, defaultUnlockPaise: 0, configured: false };
  const r = data as { image_card_paise: number; video_greeting_paise: number; default_premium_unlock_paise: number } | null;
  return r ? { imagePaise: r.image_card_paise, videoPaise: r.video_greeting_paise, defaultUnlockPaise: r.default_premium_unlock_paise, configured: true } : { ...DEFAULT_PRICING, configured: true };
}

export interface TemplateAccess { premium: boolean; unlockPaise: number }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a template (built-in id or company-template uuid) is premium and what unlocking it costs. Unknown templates are free. */
export async function templateAccess(admin: SupabaseClient, templateId: string, pricing?: StudioPricing): Promise<TemplateAccess> {
  const p = pricing ?? (await studioPricing(admin));
  if (UUID.test(templateId)) {
    const { data } = await admin.from("custom_templates").select("premium, unlock_price_paise").eq("id", templateId).maybeSingle();
    const r = data as { premium: boolean; unlock_price_paise: number | null } | null;
    return { premium: !!r?.premium && p.defaultUnlockPaise + (r?.unlock_price_paise ?? 0) > 0, unlockPaise: r?.unlock_price_paise ?? p.defaultUnlockPaise };
  }
  const base = !!getTemplate(templateId)?.premium;
  const { data } = await admin.from("invitation_template_settings").select("premium, unlock_price_paise").eq("template_id", templateId).maybeSingle();
  const r = data as { premium: boolean | null; unlock_price_paise: number | null } | null;
  const premium = r?.premium ?? base, unlockPaise = r?.unlock_price_paise ?? p.defaultUnlockPaise;
  return { premium: premium && unlockPaise > 0, unlockPaise };
}

/** Access info for every built-in template, in one query: only premium ones are listed. */
export async function builtInPremium(admin: SupabaseClient, ids: { id: string; premium?: boolean }[], pricing: StudioPricing): Promise<Record<string, number>> {
  const { data } = await admin.from("invitation_template_settings").select("template_id, premium, unlock_price_paise");
  const ov = new Map(((data ?? []) as { template_id: string; premium: boolean | null; unlock_price_paise: number | null }[]).map((r) => [r.template_id, r]));
  const out: Record<string, number> = {};
  for (const t of ids) { const o = ov.get(t.id), premium = o?.premium ?? !!t.premium, price = o?.unlock_price_paise ?? pricing.defaultUnlockPaise; if (premium && price > 0) out[t.id] = price; }
  return out;
}
