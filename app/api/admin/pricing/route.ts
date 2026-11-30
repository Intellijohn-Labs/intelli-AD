import { NextResponse } from "next/server";
import { z } from "zod";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import { studioPricing } from "@/lib/studio-pricing";

export const dynamic = "force-dynamic";
const rupees = z.number().min(0).max(10000);
const body = z.object({ imageCardRupees: rupees, videoGreetingRupees: rupees, defaultUnlockRupees: rupees });
const paise = (r: number) => Math.round(r * 100);
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });

/** Admin only: the live studio prices (₹ per image card, ₹ per video greeting, default premium unlock). */
export async function GET(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const p = await studioPricing(g.admin);
  return NextResponse.json({ configured: p.configured, imageCardRupees: p.imagePaise / 100, videoGreetingRupees: p.videoPaise / 100, defaultUnlockRupees: p.defaultUnlockPaise / 100 }, { headers: NO_STORE });
}

/** Admin only: saves the prices. Takes effect on the very next send / unlock. */
export async function PUT(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Enter prices between ₹0 and ₹10,000.");
  const { error } = await g.admin.from("studio_pricing_settings").upsert({ id: 1, image_card_paise: paise(parsed.data.imageCardRupees), video_greeting_paise: paise(parsed.data.videoGreetingRupees), default_premium_unlock_paise: paise(parsed.data.defaultUnlockRupees), updated_at: new Date().toISOString() }, { onConflict: "id" });
  if (error) { console.error("[admin/pricing]", error.message); return fail(500, "Couldn't save the prices. Run supabase/wallet.sql in the Supabase SQL editor."); }
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
