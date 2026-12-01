"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Loader2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { formatPaise } from "@/lib/wallet-shared";

/** A metallic gold ₹ coin that spins continuously around its vertical axis (still when reduced motion is on). */
function SpinningCoin({ size = 72 }: { size?: number }) {
  const reduce = useReducedMotion();
  return (
    <div style={{ perspective: 600, width: size, height: size }} aria-hidden="true">
      <motion.div style={{ width: size, height: size, transformStyle: "preserve-3d", willChange: "transform" }} animate={reduce ? undefined : { rotateY: 360 }} transition={{ duration: 3.2, ease: "linear", repeat: Infinity }}>
        <span className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border-2 border-[#FFE08A] font-extrabold text-[#5A3A00]" style={{ fontSize: size * 0.5, background: "conic-gradient(from 210deg,#FFF3C4,#F2B632,#B8860B,#FFE08A,#F2B632,#FFF3C4)", boxShadow: "inset 0 0 0 4px rgba(255,255,255,0.28), 0 6px 24px rgba(214,150,10,0.55)" }}>
          ₹
          <span className="absolute inset-0" style={{ background: "linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.8) 48%, transparent 62%)" }} />
        </span>
      </motion.div>
    </div>
  );
}

/** PremiumUnlockModal: premium-template unlock confirmation: glass + gold, with the wallet breakdown (balance, fee, remaining). */
export function PremiumUnlockModal({ name, thumb, pricePaise, balancePaise, busy, onConfirm, onClose }: { name: string; thumb?: string; pricePaise: number; balancePaise: number | null; busy: boolean; onConfirm: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("[data-primary]")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); return; }
      if (e.key !== "Tab" || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>("button:not([disabled])")];
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("keydown", key, true); prev?.focus?.(); };
  }, [onClose]);
  const remaining = balancePaise === null ? null : Math.max(0, balancePaise - pricePaise);
  return (
    <AnimatePresence>
      <motion.div className="fixed inset-0 z-[999] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-md sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <motion.div ref={ref} role="dialog" aria-modal="true" aria-label={`Unlock ${name}`} data-unlock-modal initial={{ opacity: 0, y: 40, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 320, damping: 26 }}
          className="relative w-full max-w-sm overflow-hidden rounded-t-3xl border border-[#E8B92F]/60 bg-white/85 p-5 shadow-[0_0_0_1px_rgba(255,224,138,0.35),0_30px_80px_-20px_rgba(184,134,11,0.55)] backdrop-blur-xl sm:rounded-3xl dark:bg-[#17140C]/85 dark:text-amber-50">
          <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-[#FFC933]/30 blur-3xl" />
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="absolute top-3 right-3 rounded-full p-1.5 text-slate-500 hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10"><X className="h-4 w-4" aria-hidden="true" /></button>

          <div className="relative flex items-center justify-center gap-4">
            <SpinningCoin />
            {thumb && /* eslint-disable-next-line @next/next/no-img-element */ <img src={thumb} alt="" draggable={false} className="h-20 w-14 rounded-lg border border-[#E8B92F]/60 object-cover shadow-md" />}
          </div>
          <h2 className="relative mt-3 text-center text-lg font-extrabold text-slate-900 dark:text-amber-50">Unlock {name}</h2>
          <div className="relative mt-1.5 flex justify-center"><span className="rounded-full border border-[#E8B92F]/60 bg-[#FFF3C4]/80 px-3 py-0.5 text-[11px] font-bold tracking-[0.12em] text-[#6B4A00] dark:bg-[#B8860B]/25 dark:text-amber-200">PREMIUM TEMPLATE · LIFETIME UNLOCK</span></div>

          <dl className="relative mt-4 divide-y divide-[#E8B92F]/30 overflow-hidden rounded-2xl border border-[#E8B92F]/40 bg-white/60 text-sm dark:bg-white/5">
            <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="text-slate-600 dark:text-amber-100/70">Wallet Balance</dt><dd className="font-bold">{balancePaise === null ? "—" : formatPaise(balancePaise)}</dd></div>
            <div className="flex items-center justify-between bg-[#FFF3C4]/50 px-3.5 py-2.5 dark:bg-[#B8860B]/15"><dt className="font-semibold text-[#7A5200] dark:text-amber-200">Unlock Charge</dt><dd className="inline-flex items-center gap-1.5 font-extrabold text-[#B8760A] dark:text-amber-300"><span aria-hidden="true" className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-[#8A5A00]/60 text-[9px] text-[#5A3A00]" style={{ background: "conic-gradient(from 210deg,#FFF3C4,#F2B632,#B8860B,#FFE08A,#F2B632,#FFF3C4)" }}>₹</span>- {formatPaise(pricePaise)}</dd></div>
            <div className="flex items-center justify-between px-3.5 py-2.5"><dt className="text-slate-600 dark:text-amber-100/70">Balance After Unlock</dt><dd className="font-extrabold">{remaining === null ? "—" : formatPaise(remaining)}</dd></div>
          </dl>

          <div className="relative mt-4 flex gap-2.5">
            <button type="button" onClick={onClose} disabled={busy} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/20 dark:text-amber-50 dark:hover:bg-white/10">Cancel</button>
            <button type="button" data-primary onClick={onConfirm} disabled={busy} className="group relative inline-flex min-h-11 flex-[1.6] items-center justify-center gap-2 overflow-hidden rounded-xl border border-[#FFE08A] px-4 text-sm font-extrabold text-[#3B2A00] shadow-[0_6px_20px_rgba(214,150,10,0.45)] transition-transform active:scale-[0.98] disabled:opacity-70" style={{ background: "linear-gradient(135deg,#FFF3C4,#F2B632 55%,#C98F0A)" }}>
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-white/50 opacity-0 transition-all duration-700 group-hover:left-[130%] group-hover:opacity-100" />
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <span aria-hidden="true">🪙</span>}
              {busy ? "Unlocking…" : `Unlock for ${formatPaise(pricePaise)}`}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
