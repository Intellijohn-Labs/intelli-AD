"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Building2, FileText, Gift, Heart, LogOut, Newspaper, Send, UserRound, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isStudioPath } from "@/components/layout/chrome-only";
import { useEffect, useRef, useState } from "react";
import { useToast } from "@/components/ui/toast";
import { useI18n } from "@/context/language-context";
import { useAuth } from "@/lib/auth";
import { useWallet } from "@/components/wallet/use-wallet";
import { OrdersMenu } from "@/components/auth/orders-menu";
import { WalletPill } from "@/components/wallet/wallet-pill";
import { formatPaise } from "@/lib/wallet-shared";

/** Profile avatar + dropdown (name, bookings, drafts, Logout). */
export function AuthControl({ className }: { className?: string }) {
  const { user, ready, signOut } = useAuth();
  const studio = isStudioPath(usePathname());
  const { t } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const { data: wallet } = useWallet(0, !!user);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  // Signed-out visitors never see the site chrome (they are bounced to /login), so only the profile control is needed.
  if (!ready || !user) return <span className={className} style={{ width: 36, height: 36 }} aria-hidden="true" />;

  const initials = user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const item = "flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-100";
  return (
    <div className={`flex items-center gap-2 ${className ?? ""}`}>
    <WalletPill />
    <OrdersMenu />
    <div ref={wrap} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={user.name} onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-500 dark:border-[#35363B] dark:text-[#FFFFFF] dark:hover:border-[#FFFFFF] dark:hover:text-white">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-acc text-[10px] font-bold text-white">{initials}</span>
        <span className="hidden max-w-[9rem] truncate lg:inline">{user.name}</span>
        {user.partner_status && <span className={`hidden rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase lg:inline ${user.partner_status === "approved" ? "bg-blue-600 text-white [.agency-theme_&]:bg-[#FFBA08] [.agency-theme_&]:text-[#0A2472]" : "bg-amber-100 text-amber-800"}`}>{user.partner_status === "approved" ? "Partner" : "Pending"}</span>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}
            className="fixed top-[4.25rem] right-3 z-50 w-60 max-w-[calc(100vw-1.5rem)] overflow-hidden min-[1120px]:absolute min-[1120px]:top-auto min-[1120px]:right-0 min-[1120px]:mt-2 rounded-xl border border-slate-200 bg-white shadow-lg dark:border-[#35363B]">
            <div className="border-b border-zinc-100 px-4 py-3">
              <p className="flex items-center gap-1.5 text-sm font-bold text-zinc-900"><span className="truncate">{user.name}</span>{user.partner_status === "approved" && <span className="shrink-0 rounded-full bg-blue-600 px-1.5 py-0.5 text-[9px] font-bold text-white uppercase [.agency-theme_&]:bg-[#0A2472]">Partner</span>}</p>
              <p className="truncate text-xs text-zinc-500">{user.identifier}</p>
            </div>
            {wallet && <Link role="menuitem" href="/wallet" onClick={() => setOpen(false)} className={`${item} justify-between`}><span className="inline-flex items-center gap-2"><Wallet className="h-4 w-4" /> Wallet</span><span className="font-bold tabular-nums">{formatPaise(wallet.balancePaise)}</span></Link>}
            {user.is_agency && (
              <>
                <Link role="menuitem" href="/agency/newspaper-request" onClick={() => setOpen(false)} className={item}><Send className="h-4 w-4" /> Submit a newspaper ad request</Link>
                <Link role="menuitem" href="/agency/dashboard" onClick={() => setOpen(false)} className={item}><Building2 className="h-4 w-4" /> Partner dashboard</Link>
              </>
            )}
            {studio ? (
              <>
                <Link role="menuitem" href="/invitation-cards?mode=invitation" onClick={() => setOpen(false)} className={item}><Heart className="h-4 w-4" /> Invitation Cards</Link>
                <Link role="menuitem" href="/invitation-cards?mode=greeting" onClick={() => setOpen(false)} className={item}><Gift className="h-4 w-4" /> Greeting Cards</Link>
              </>
            ) : (
              <Link role="menuitem" href="/account/bookings" onClick={() => setOpen(false)} className={item}><Newspaper className="h-4 w-4" /> {t("My Bookings")}</Link>
            )}
            <Link role="menuitem" href="/account/profile" onClick={() => setOpen(false)} className={item}><UserRound className="h-4 w-4" /> Profile</Link>
            {!studio && <Link role="menuitem" href="/account/drafts" onClick={() => setOpen(false)} className={item}><FileText className="h-4 w-4" /> {t("Ad Drafts")}</Link>}
            <button role="menuitem" type="button" className={`${item} border-t border-zinc-100 text-red-600 hover:bg-red-50`}
              onClick={() => { void signOut(); setOpen(false); toast("Signed out"); }}>
              <LogOut className="h-4 w-4" /> {t("Sign Out")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
    </div>
  );
}
