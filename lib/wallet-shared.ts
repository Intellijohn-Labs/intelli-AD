/** Wallet types and formatting shared by the browser and the server. All money is integer paise (100 paise = 1 rupee). */
export type WalletTxType = "credit" | "debit" | "refund";
export type WalletCategory = "topup" | "card_dispatch" | "video_dispatch" | "premium_unlock" | "newspaper_ad" | "admin_adjustment";
export interface WalletTx { id: string; type: WalletTxType; amountPaise: number; balanceAfterPaise: number; category: WalletCategory; referenceId: string | null; description: string; createdAt: string }
export interface WalletSummary { balancePaise: number; transactions: WalletTx[]; nextPage: number | null; /** Admin-set studio prices in paise (0 = that charge is off). */ pricing: StudioPricing; /** Premium templates this user has already unlocked. */ unlockedTemplateIds: string[]; demoTopup: boolean }
export interface StudioPricing { imagePaise: number; videoPaise: number; defaultUnlockPaise: number }
export const DEFAULT_PRICING: StudioPricing = { imagePaise: 100, videoPaise: 200, defaultUnlockPaise: 2900 };

export const TOPUP_PACKS_RUPEES = [100, 500, 1000, 2500] as const;
export const TOPUP_MIN_RUPEES = 10, TOPUP_MAX_RUPEES = 50000;
export const CATEGORY_LABEL: Record<WalletCategory, string> = { topup: "Top-up", card_dispatch: "Card dispatch", video_dispatch: "Video dispatch", premium_unlock: "Premium unlock", newspaper_ad: "Newspaper ad", admin_adjustment: "Admin adjustment" };

/** 50000 -> "₹500", 12550 -> "₹125.50" (Indian digit grouping). */
export function formatPaise(paise: number): string {
  const r = paise / 100, whole = Number.isInteger(r);
  return `₹${r.toLocaleString("en-IN", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
/** Tells every open wallet pill / page to re-read the balance. */
export const WALLET_CHANGED = "wallet-changed";
export const notifyWalletChanged = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(WALLET_CHANGED)); };
