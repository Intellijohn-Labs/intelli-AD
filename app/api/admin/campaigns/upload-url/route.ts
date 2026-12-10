import { NextResponse } from "next/server";
import { z } from "zod";
import { CAMPAIGN_MEDIA, LOGO_MAX_BYTES, MAX_CAMPAIGN_BYTES } from "@/lib/campaign";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";

export const dynamic = "force-dynamic";
const body = z.object({ contentType: z.string().refine((t) => CAMPAIGN_MEDIA[t]?.kind === "image", "Use a PNG, JPG or WEBP poster."), size: z.number().int().positive().max(MAX_CAMPAIGN_BYTES, "Files can be up to 16 MB."), /** "logo": the footer logo (stored under campaigns/logos/, up to 2 MB). */ purpose: z.enum(["poster", "logo"]).default("poster") })
  .refine((v) => v.purpose !== "logo" || v.size <= LOGO_MAX_BYTES, { message: "Logos can be up to 2 MB." });

/** Admin only: a one-time signed upload URL for a campaign poster (stored under campaigns/ in the public template bucket so WhatsApp can fetch it). */
export async function POST(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400, headers: NO_STORE });
  const path = `campaigns/${parsed.data.purpose === "logo" ? "logos/" : ""}${crypto.randomUUID()}.${CAMPAIGN_MEDIA[parsed.data.contentType].ext}`;
  const { data, error } = await g.admin.storage.from(TEMPLATE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("[admin/campaigns/upload-url]", error?.message);
    return NextResponse.json({ error: "Couldn't prepare the upload. Run supabase/custom_templates.sql (it creates the company-templates bucket)." }, { status: 502, headers: NO_STORE });
  }
  return NextResponse.json({ path, token: data.token }, { headers: NO_STORE });
}
