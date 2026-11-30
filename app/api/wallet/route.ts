import { NextResponse } from "next/server";
import { studioPricing } from "@/lib/studio-pricing";
import { demoTopupEnabled, unlockedTemplateIds, walletBalance, walletTransactions } from "@/lib/wallet";
import { fail, NO_STORE, SETUP, walletGate } from "@/lib/wallet-api";
import type { WalletSummary } from "@/lib/wallet-shared";

export const dynamic = "force-dynamic";

/** The signed-in user's balance, unlocked templates, studio prices and (paginated) passbook. `?limit=0` skips the passbook (the header pill uses that). */
export async function GET(req: Request) {
  const g = await walletGate(req);
  if ("error" in g) return g.error;
  const sp = new URL(req.url).searchParams, limit = Math.min(50, Math.max(0, Number(sp.get("limit") ?? 20) || 0)), page = Math.max(0, Number(sp.get("page") ?? 0) || 0);
  // Everything the wallet needs, fetched at once.
  const [balance, pricing, unlocked, tx] = await Promise.all([walletBalance(g.admin, g.user.id), studioPricing(g.admin), unlockedTemplateIds(g.admin, g.user.id), limit > 0 ? walletTransactions(g.admin, g.user.id, page, limit) : Promise.resolve({ txs: [], hasMore: false })]);
  if (balance === null) return fail(503, `The wallet isn't set up yet. ${SETUP}`, { setup: true });
  const body: WalletSummary = { balancePaise: balance, transactions: tx?.txs ?? [], nextPage: tx?.hasMore ? page + 1 : null, pricing: { imagePaise: pricing.imagePaise, videoPaise: pricing.videoPaise, defaultUnlockPaise: pricing.defaultUnlockPaise }, unlockedTemplateIds: unlocked, demoTopup: demoTopupEnabled() };
  return NextResponse.json(body, { headers: NO_STORE });
}
