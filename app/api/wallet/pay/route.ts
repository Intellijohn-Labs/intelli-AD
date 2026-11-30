import { NextResponse } from "next/server";
import { z } from "zod";
import { priceBooking, offerColumns } from "@/lib/booking-offer";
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
  // The bill is computed here, never taken from the browser: gross = the booking's stored total, minus this account's own agency offer (if it's an approved agency).
  const priced = await priceBooking(g.admin, g.user, ref);
  if (!priced) return fail(404, "We couldn't find that booking. Please try again.");
  const { booking: row, price } = priced;
  const paise = Math.round(price.net * 100);
  if (!Number.isFinite(paise) || paise <= 0 || paise > 5_000_000_00) return fail(400, "This booking has no payable amount.");
  const note = price.applied ? ` (agency offer ${price.percent}% applied, −₹${price.discount.toLocaleString("en-IN")} off ₹${price.gross.toLocaleString("en-IN")})` : "";
  const r = await walletApply(g.admin, g.user.id, "debit", paise, "newspaper_ad", ref, `Newspaper ad booking ${ref}${note}`);
  if (r.code === "insufficient_funds") return fail(402, "Your wallet balance is too low for this booking.", { code: "insufficient-funds", balancePaise: r.balancePaise, pricePaise: paise });
  if (!r.ok) return fail(503, "Couldn't take the payment from your wallet. Nothing was charged.");
  const upd = await g.admin.from("bookings").update({ status: "confirmed", ...offerColumns(price), customer_details: { ...(row.customer_details ?? {}), paidWith: "wallet", walletTx: r.txId, ...(price.applied ? { agencyOffer: { agencyId: price.agencyId, percent: price.percent, discount: price.discount, net: price.net } } : {}) } }).eq("booking_ref", ref);
  if (upd.error) {
    console.error("[wallet/pay] booking update failed, refunding:", upd.error.message);
    await walletApply(g.admin, g.user.id, "refund", paise, "newspaper_ad", ref, `Refund: booking ${ref} couldn't be confirmed`);
    return fail(500, "We couldn't confirm the booking, so your wallet was refunded. Please try again.");
  }
  return NextResponse.json({ balancePaise: r.balancePaise, paidPaise: paise, gross: price.gross, offerPercent: price.applied ? price.percent : 0, discount: price.applied ? price.discount : 0, net: price.net }, { headers: NO_STORE });
}
