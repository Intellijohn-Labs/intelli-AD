"use client";

import { Wallet } from "lucide-react";
import Link from "next/link";
import { formatPaise } from "@/lib/wallet-shared";
import { useWallet } from "./use-wallet";

/** The live balance chip in the header (links to /wallet). Renders nothing until the wallet answers, or when the wallet isn't set up. */
export function WalletPill() {
  const { data } = useWallet(0);
  if (!data) return null;
  return (
    <Link href="/wallet" data-wallet-pill aria-label={`Wallet balance ${formatPaise(data.balancePaise)}. Open wallet`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-bold text-slate-800 tabular-nums transition-colors hover:border-slate-400 hover:text-black dark:border-slate-700 dark:text-slate-100">
      <Wallet className="h-3.5 w-3.5 text-[#D12014]" aria-hidden="true" />{formatPaise(data.balancePaise)}
    </Link>
  );
}
