import type { Metadata } from "next";
import { TemplateAdmin } from "@/components/admin/template-admin";
import { studioPricing } from "@/lib/studio-pricing";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Templates" };
export const dynamic = "force-dynamic";

type Row = { template_id: string; enabled: boolean; deleted: boolean; premium?: boolean | null; unlock_price_paise?: number | null };

/** One library for every template: the built-in designs (with their saved on / off / removed / premium settings) and the uploaded ones (loaded by the client from a cached endpoint). */
export default async function TemplatesPage() {
  const admin = createAdminClient();
  let rows: Row[] = [], available = false, defaultUnlockPaise = 2900;
  if (admin) {
    // One settings query (statuses and premium overrides together) and the pricing run in parallel; the premium columns come from wallet.sql, so fall back without them.
    const [pricing, full] = await Promise.all([studioPricing(admin), admin.from("invitation_template_settings").select("template_id, enabled, deleted, premium, unlock_price_paise")]);
    if (pricing.configured) defaultUnlockPaise = pricing.defaultUnlockPaise;
    if (!full.error) { rows = (full.data ?? []) as Row[]; available = true; }
    else { const lean = await admin.from("invitation_template_settings").select("template_id, enabled, deleted"); if (!lean.error) { rows = (lean.data ?? []) as Row[]; available = true; } }
  }
  const access = Object.fromEntries(rows.map((r) => [r.template_id, { premium: r.premium ?? null, unlockPaise: r.unlock_price_paise ?? null }]));
  return <TemplateAdmin initialDisabled={rows.filter((r) => !r.enabled).map((r) => r.template_id)} initialDeleted={rows.filter((r) => r.deleted).map((r) => r.template_id)} available={available} initialAccess={access} defaultUnlockPaise={defaultUnlockPaise} />;
}
