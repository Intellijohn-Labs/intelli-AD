/** Agency offer maths shared by the browser (to show the breakdown) and the server (the only place it is enforced). Amounts are rupees. */
export interface OfferBreakdown { gross: number; percent: number; discount: number; net: number }

/** discount = Math.round(gross × percent / 100), net = gross − discount. */
export function applyOffer(gross: number, percent: number): OfferBreakdown {
  const g = Math.max(0, Math.round(gross * 100) / 100), p = Math.min(100, Math.max(0, Number.isFinite(percent) ? percent : 0));
  const discount = Math.min(g, Math.round((g * p) / 100));
  return { gross: g, percent: p, discount, net: Math.round((g - discount) * 100) / 100 };
}
export interface AgencyOffer { approved: boolean; status: AgencyStatus | null; offerPercent: number; agencyName: string; agencyId: string | null }
export type AgencyStatus = "pending" | "approved" | "rejected" | "suspended";
