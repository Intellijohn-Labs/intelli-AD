import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { WalletCategory, WalletTx, WalletTxType } from "@/lib/wallet-shared";

export interface WalletResult { ok: boolean; code: "ok" | "duplicate" | "insufficient_funds" | "invalid_amount" | "invalid_type" | "error"; balancePaise: number; txId: string | null }

/** Credits, debits or refunds one wallet atomically (the wallet_apply SQL function): never below zero, idempotent per `reference`. */
export async function walletApply(admin: SupabaseClient, userId: string, type: WalletTxType, amountPaise: number, category: WalletCategory, reference: string | null, description: string): Promise<WalletResult> {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return { ok: false, code: "invalid_amount", balancePaise: 0, txId: null };
  const { data, error } = await admin.rpc("wallet_apply", { p_user: userId, p_type: type, p_amount: amountPaise, p_category: category, p_ref: reference, p_desc: description.slice(0, 300) });
  if (error) { console.error("[wallet] wallet_apply failed:", error.message); return { ok: false, code: "error", balancePaise: 0, txId: null }; }
  const r = (Array.isArray(data) ? data[0] : data) as { ok: boolean; code: WalletResult["code"]; balance_paise: number | string; tx_id: string | null } | null;
  if (!r) return { ok: false, code: "error", balancePaise: 0, txId: null };
  return { ok: r.ok, code: r.code, balancePaise: Number(r.balance_paise), txId: r.tx_id };
}

/** Current balance in paise (0 when the wallet doesn't exist yet). Null when the wallet tables aren't set up. */
export async function walletBalance(admin: SupabaseClient, userId: string): Promise<number | null> {
  const { data, error } = await admin.from("user_wallets").select("balance_paise").eq("user_id", userId).maybeSingle();
  if (error) { console.error("[wallet] balance read failed:", error.message); return null; }
  return data ? Number((data as { balance_paise: number | string }).balance_paise) : 0;
}

export async function walletTransactions(admin: SupabaseClient, userId: string, page: number, pageSize: number) {
  const from = page * pageSize;
  const { data, error } = await admin.from("wallet_transactions").select("id, type, amount_paise, balance_after_paise, category, reference_id, description, created_at")
    .eq("user_id", userId).order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, from + pageSize); // one extra row tells us whether there's a next page
  if (error) { console.error("[wallet] passbook read failed:", error.message); return null; }
  const rows = (data ?? []) as { id: string; type: WalletTxType; amount_paise: number | string; balance_after_paise: number | string; category: WalletCategory; reference_id: string | null; description: string; created_at: string }[];
  const txs: WalletTx[] = rows.slice(0, pageSize).map((r) => ({ id: r.id, type: r.type, amountPaise: Number(r.amount_paise), balanceAfterPaise: Number(r.balance_after_paise), category: r.category, referenceId: r.reference_id, description: r.description, createdAt: r.created_at }));
  return { txs, hasMore: rows.length > pageSize };
}

/**
 * Instant demo top-ups give free credit, so they're off in production unless WALLET_DEMO_TOPUP=true is set on purpose (until the payment gateway
 * webhook credits wallets instead). In development they're on unless WALLET_DEMO_TOPUP=false.
 */
/** Free demo credit: only when WALLET_DEMO_TOPUP is exactly "true" AND this is not a production build. Unset, "false", or any other value keeps it off. */
export const demoTopupEnabled = () => process.env.WALLET_DEMO_TOPUP === "true" && process.env.NODE_ENV !== "production";

export interface UnlockResult { ok: boolean; code: "ok" | "already_unlocked" | "insufficient_funds" | "error"; balancePaise: number; txId: string | null }
/** One-time premium unlock: wallet debit + unlock record in one transaction (wallet_unlock_template). */
export async function walletUnlockTemplate(admin: SupabaseClient, userId: string, templateId: string, pricePaise: number, description: string): Promise<UnlockResult> {
  const { data, error } = await admin.rpc("wallet_unlock_template", { p_user: userId, p_template: templateId, p_price: Math.max(0, Math.floor(pricePaise)), p_desc: description.slice(0, 300) });
  if (error) { console.error("[wallet] unlock failed:", error.message); return { ok: false, code: "error", balancePaise: 0, txId: null }; }
  const r = (Array.isArray(data) ? data[0] : data) as { ok: boolean; code: UnlockResult["code"]; balance_paise: number | string; tx_id: string | null } | null;
  return r ? { ok: r.ok, code: r.code, balancePaise: Number(r.balance_paise), txId: r.tx_id } : { ok: false, code: "error", balancePaise: 0, txId: null };
}

export async function unlockedTemplateIds(admin: SupabaseClient, userId: string): Promise<string[]> {
  const { data } = await admin.from("user_unlocked_templates").select("template_id").eq("user_id", userId);
  return ((data ?? []) as { template_id: string }[]).map((r) => r.template_id);
}
