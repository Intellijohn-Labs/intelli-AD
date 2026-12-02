import { NextResponse } from "next/server";
import { z } from "zod";
import { demoTopupEnabled, walletApply } from "@/lib/wallet";
import { fail, limited, NO_STORE, SETUP, walletGate } from "@/lib/wallet-api";
import { TOPUP_MAX_RUPEES, TOPUP_MIN_RUPEES } from "@/lib/wallet-shared";

export const dynamic = "force-dynamic";
const body = z.object({ amountRupees: z.number().int().min(TOPUP_MIN_RUPEES, `The minimum top-up is ₹${TOPUP_MIN_RUPEES}.`).max(TOPUP_MAX_RUPEES, `The maximum top-up is ₹${TOPUP_MAX_RUPEES.toLocaleString("en-IN")}.`) });

/**
 * Adds money to the signed-in user's wallet. Today this is an instant demo credit (gated by demoTopupEnabled(): only when WALLET_DEMO_TOPUP is exactly "true"
 * and NODE_ENV is not production; otherwise this route refuses every request). To go live, replace the credit below with a Razorpay order here and move the walletApply(..."topup") call into the
 * payment-success webhook, keyed by the Razorpay payment id as `reference` so a repeated webhook can't credit twice.
 */
export async function POST(req: Request) {
  const g = await walletGate(req, true);
  if ("error" in g) return g.error;
  if (!demoTopupEnabled()) return fail(503, "Online payments aren't connected yet, so top-ups are switched off. Please contact support to add credit.", { code: "topup-disabled" });
  if (limited(`topup:${g.user.id}`, 20, 600_000)) return fail(429, "Too many top-ups. Please wait a few minutes.");
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Enter a valid amount.");
  const r = await walletApply(g.admin, g.user.id, "credit", parsed.data.amountRupees * 100, "topup", `demo-${crypto.randomUUID()}`, "Wallet top-up (demo credit)");
  if (!r.ok) return fail(r.code === "error" ? 503 : 400, r.code === "error" ? `Couldn't add the money. ${SETUP}` : "Couldn't add the money.");
  return NextResponse.json({ balancePaise: r.balancePaise }, { headers: NO_STORE });
}
