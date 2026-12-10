import { NextResponse } from "next/server";
import { z } from "zod";
import { bodyVariable, CAMPAIGN_IMAGE_PATH, indianMobile, needsRender } from "@/lib/campaign";
import { renderPersonalizedPoster } from "@/lib/campaign-poster";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import { sendWhatsAppTemplateCampaign } from "@/lib/invitation-delivery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

const layer = z.object({
  enabled: z.boolean(), text: z.string().max(120), x: z.number().min(0).max(100), y: z.number().min(0).max(100), size: z.number().min(12).max(64),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/), font: z.enum(["sans", "serif", "display", "script", "mono"]), effect: z.enum(["none", "glow", "pop", "shimmer", "highlight"]),
  pill: z.boolean(), pillColor: z.string().regex(/^#[0-9a-fA-F]{6}$/), pillOpacity: z.number().min(10).max(100),
});

const body = z.object({
  phone: z.string().trim().max(32),
  name: z.string().trim().max(80).default(""),
  mediaPath: z.string().regex(CAMPAIGN_IMAGE_PATH, "Upload a PNG, JPG or WEBP poster."),
  /** Optional admin override of the approved Meta template (defaults to WAAU_CAMPAIGN_TEMPLATE_NAME, then "adtest"). */
  templateName: z.string().trim().regex(/^[a-z0-9_]{1,100}$/, "Template names use lowercase letters, digits and underscores.").optional(),
  /** The poster designer: the "To: {name}" and Footer layers, plus the uploaded poster's pixel size (for the aspect ratio). */
  design: z.object({ to: layer, footer: layer, width: z.number().int().min(100).max(8000), height: z.number().int().min(100).max(8000) }).optional(),
  /** Send the caption as the template's body variable {{1}} (only for templates that have one). */
  caption: z.string().trim().max(1000).optional(),
});

/**
 * Admin only (proxy.ts 401/403 + adminGate: same-origin, verified session, admin role): sends ONE approved-template WhatsApp message
 * (image header, optional body variable) through the Waau Meta Cloud API. When the design has something to print for this recipient (the "To: {name}" layer, which needs a name, or the Footer layer, which does not),
 * the poster is first rendered with those layers printed on it and stored under campaigns/personalized/. The browser calls this once per recipient with its own pause.
 * Internal tool: no wallet is touched.
 */
export async function POST(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const b = parsed.data;
  const to = indianMobile(b.phone);
  if (!to) return fail(400, "Not a valid Indian mobile number.");
  if (!process.env.WAAU_API_KEY || !(process.env.WAAU_CAMPAIGN_API_URL || process.env.WAAU_API_URL)) return fail(503, "Waau WhatsApp isn't configured (set WAAU_API_URL and WAAU_API_KEY).");

  const bucket = g.admin.storage.from(TEMPLATE_BUCKET);
  let imageUrl = bucket.getPublicUrl(b.mediaPath).data.publicUrl;
  if (b.design && needsRender(b.design, b.name)) {
    try {
      const src = await fetch(imageUrl, { signal: AbortSignal.timeout(15_000) });
      const mime = src.headers.get("content-type")?.split(";")[0] ?? "image/png";
      if (!src.ok || !mime.startsWith("image/")) return fail(502, "Couldn't read the uploaded poster.");
      const { width, height, ...design } = b.design;
      const png = await renderPersonalizedPoster({ poster: Buffer.from(await src.arrayBuffer()), mime, width, height, name: b.name, design });
      const path = `campaigns/personalized/${crypto.randomUUID()}.png`;
      const up = await bucket.upload(path, png, { contentType: "image/png", upsert: false });
      if (up.error) return fail(502, "Couldn't store the personalised poster.");
      imageUrl = bucket.getPublicUrl(path).data.publicUrl;
    } catch (e) {
      console.error("[admin/campaigns/dispatch] render failed:", e instanceof Error ? e.message : e);
      return fail(502, "Couldn't render the personalised poster.");
    }
  }
  const bodyText = b.caption ? bodyVariable(b.caption, b.name) : undefined;
  const r = await sendWhatsAppTemplateCampaign({ to, imageUrl, templateName: b.templateName, bodyText });
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error.slice(0, 200) }, { status: r.status === 503 ? 503 : 502, headers: NO_STORE });
  return NextResponse.json({ ok: true, ref: r.ref }, { headers: NO_STORE });
}
