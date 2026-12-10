import { NextResponse } from "next/server";
import { z } from "zod";
import { CAMPAIGN_MEDIA, CAMPAIGN_PATH, composeCaption, indianMobile } from "@/lib/campaign";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import { sendViaWaau } from "@/lib/invitation-delivery";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

const body = z.object({
  phone: z.string().trim().max(32),
  name: z.string().trim().max(80).default(""),
  caption: z.string().trim().max(1000).default(""),
  link: z.string().trim().max(500).refine((l) => l === "" || /^https?:\/\/\S+$/i.test(l), "The link must start with http:// or https://").default(""),
  mediaPath: z.string().regex(CAMPAIGN_PATH).optional(),
}).refine((v) => v.caption || v.mediaPath, "Add a caption or a poster / video.");

/**
 * Admin only (proxy.ts 401/403 + adminGate: same-origin, verified session, admin role): sends ONE campaign message through the Waau Panel.
 * The browser calls this once per recipient with its own delay between calls, so progress is live and a long list never hits a function timeout.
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
  if (!process.env.WAAU_API_URL || !process.env.WAAU_API_KEY) return fail(503, "Waau WhatsApp isn't configured (set WAAU_API_URL and WAAU_API_KEY).");

  let mediaUrl = "", mediaType: "image" | "video" = "image", filename = "campaign";
  if (b.mediaPath) {
    mediaUrl = g.admin.storage.from(TEMPLATE_BUCKET).getPublicUrl(b.mediaPath).data.publicUrl;
    const ext = b.mediaPath.split(".").pop()!;
    mediaType = Object.values(CAMPAIGN_MEDIA).find((m) => m.ext === ext)?.kind ?? "image";
    filename = `campaign.${ext}`;
  }
  const message = composeCaption(b.caption, b.link, b.name);
  const r = await sendViaWaau({ to, message, mediaUrl, mediaType, filename, reference: `campaign-${crypto.randomUUID()}` });
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error.slice(0, 200) }, { status: 502, headers: NO_STORE });
  return NextResponse.json({ ok: true, ref: r.ref }, { headers: NO_STORE });
}
