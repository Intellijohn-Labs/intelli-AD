import { NextResponse } from "next/server";
import { z } from "zod";
import { TEMPLATES } from "@/lib/wedding";
import { adminGate } from "@/lib/custom-templates-server";

const IDS = new Set(TEMPLATES.map((t) => t.id));
const body = z.object({
  templateId: z.string().refine((id) => IDS.has(id), "Unknown template."),
  enabled: z.boolean().optional(),
  deleted: z.boolean().optional(),
  /** true / false force Premium / Free; null goes back to the template's built-in default. */
  premium: z.boolean().nullable().optional(),
  /** Unlock price in paise; null uses the default unlock price from Studio Pricing. */
  unlockPricePaise: z.number().int().min(0).max(10_000_000).nullable().optional(),
}).refine((v) => v.enabled !== undefined || v.deleted !== undefined || v.premium !== undefined || v.unlockPricePaise !== undefined, "Nothing to change.");

/** Admin only: enable / disable a template, or soft-delete / restore it. */
export async function PATCH(request: Request) {
  const g = await adminGate(request); // origin check + session (401) + admin role (403) before anything else
  if ("error" in g) return g.error;

  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
  const admin = g.admin;

  const { templateId, enabled, deleted, premium, unlockPricePaise } = parsed.data;
  const { error } = await admin.from("invitation_template_settings").upsert(
    { template_id: templateId, ...(enabled !== undefined ? { enabled } : {}), ...(deleted !== undefined ? { deleted } : {}), ...(premium !== undefined ? { premium } : {}), ...(unlockPricePaise !== undefined ? { unlock_price_paise: unlockPricePaise } : {}), updated_at: new Date().toISOString() },
    { onConflict: "template_id" },
  );
  if (error) {
    console.error("[admin/invitations/templates]", error.message);
    return NextResponse.json({ error: /premium|unlock_price/.test(error.message) ? "Couldn't save. Run supabase/wallet.sql (it adds the premium columns)." : "Couldn't save. Run the invitation_template_settings SQL from supabase/schema.sql." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, templateId });
}
