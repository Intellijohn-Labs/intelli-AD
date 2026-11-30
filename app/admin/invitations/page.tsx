import type { Metadata } from "next";
import { TemplateManager } from "@/components/admin/template-manager";
import { getTemplateStatuses } from "@/lib/invitation-template-status";
import { studioPricing } from "@/lib/studio-pricing";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Invitation Templates" };
export const dynamic = "force-dynamic";

export default async function InvitationTemplatesPage() {
  const s = await getTemplateStatuses();
  const admin = createAdminClient();
  let access: Record<string, { premium: boolean | null; unlockPaise: number | null }> = {}, defaultUnlockPaise = 2900;
  if (admin) {
    const pricing = await studioPricing(admin); if (pricing.configured) defaultUnlockPaise = pricing.defaultUnlockPaise;
    const { data } = await admin.from("invitation_template_settings").select("template_id, premium, unlock_price_paise");
    access = Object.fromEntries(((data ?? []) as { template_id: string; premium: boolean | null; unlock_price_paise: number | null }[]).map((r) => [r.template_id, { premium: r.premium, unlockPaise: r.unlock_price_paise }]));
  }
  return <TemplateManager initialDisabled={s.disabled} initialDeleted={s.deleted} available={s.available} initialAccess={access} defaultUnlockPaise={defaultUnlockPaise} />;
}
