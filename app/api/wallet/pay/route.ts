import { NextResponse } from "next/server";
import { z } from "zod";
import { walletApply } from "@/lib/wallet";
import { fail, NO_STORE, walletGate } from "@/lib/wallet-api";

export const dynamic = "force-dynamic";
const body = z.object({ bookingRef: z.string().regex(/^INT-\d{4}-\d{6}$/, "Bad booking reference.") });

/**
 * Pays a newspaper-ad booking from the wallet. The amount is the total the booking row itself stores (never a number from the browser), the debit is
 * idempotent per booking reference, and the booking is marked confirmed; if that update fails the debit is refunded.
 */
export async function POST(req: Request) {
  const g = await walletGate(req, true);
  if ("error" in g) return g.error;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const ref = parsed.data.bookingRef;
  const { data: bk, error } = await g.admin.from("bookings").select("booking_ref, status, pricing, customer_details").eq("booking_ref", ref).maybeSingle();
  if (error || !bk) return fail(404, "We couldn't find that booking. Please try again.");
  const row = bk as { status: string; pricing: { total?: number }; customer_details: Record<string, unknown> };
  const paise = Math.round(Number(row.pricing?.total ?? 0) * 100);
  if (!Number.isFinite(paise) || paise <= 0 || paise > 5_000_000_00) return fail(400, "This booking has no payable amount.");
  const r = await walletApply(g.admin, g.user.id, "debit", paise, "newspaper_ad", ref, `Newspaper ad booking ${ref}`);
  if (r.code === "insufficient_funds") return fail(402, "Your wallet balance is too low for this booking.", { code: "insufficient-funds", balancePaise: r.balancePaise, pricePaise: paise });
  if (!r.ok) return fail(503, "Couldn't take the payment from your wallet. Nothing was charged.");
  const upd = await g.admin.from("bookings").update({ status: "confirmed", customer_details: { ...row.customer_details, paidWith: "wallet", walletTx: r.txId } }).eq("booking_ref", ref);
  if (upd.error) {
    console.error("[wallet/pay] booking update failed, refunding:", upd.error.message);
    await walletApply(g.admin, g.user.id, "refund", paise, "newspaper_ad", ref, `Refund: booking ${ref} couldn't be confirmed`);
    return fail(500, "We couldn't confirm the booking, so your wallet was refunded. Please try again.");
  }
  return NextResponse.json({ balancePaise: r.balancePaise, paidPaise: paise }, { headers: NO_STORE });
}
