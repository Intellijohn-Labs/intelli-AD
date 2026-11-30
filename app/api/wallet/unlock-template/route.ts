import { NextResponse } from "next/server";
import { z } from "zod";
import { studioPricing, templateAccess } from "@/lib/studio-pricing";
import { walletUnlockTemplate } from "@/lib/wallet";
import { fail, NO_STORE, SETUP, walletGate } from "@/lib/wallet-api";

export const dynamic = "force-dynamic";
const body = z.object({ templateId: z.string().trim().min(1).max(80) });

/** One-time premium unlock: the server decides the price (admin override or default), debits the wallet and records the unlock atomically. */
export async function POST(req: Request) {
  const g = await walletGate(req, true);
  if ("error" in g) return g.error;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, "Say which template to unlock.");
  const pricing = await studioPricing(g.admin);
  if (!pricing.configured) return fail(503, `The wallet isn't set up yet. ${SETUP}`);
  const acc = await templateAccess(g.admin, parsed.data.templateId, pricing);
  if (!acc.premium) return NextResponse.json({ unlocked: true, free: true, priceRupees: 0 }, { headers: NO_STORE }); // nothing to buy
  const r = await walletUnlockTemplate(g.admin, g.user.id, parsed.data.templateId, acc.unlockPaise, `Unlocked premium template`);
  if (r.code === "insufficient_funds") return fail(402, "Your wallet balance is too low to unlock this template.", { code: "insufficient-funds", balancePaise: r.balancePaise, pricePaise: acc.unlockPaise });
  if (!r.ok) return fail(503, `Couldn't unlock the template. ${SETUP}`);
  return NextResponse.json({ unlocked: true, balancePaise: r.balancePaise, pricePaise: acc.unlockPaise, already: r.code === "already_unlocked" }, { headers: NO_STORE });
}
