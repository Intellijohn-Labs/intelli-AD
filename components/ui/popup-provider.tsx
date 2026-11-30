"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, Check, CircleHelp, Info, Trash2, Wallet, X, XCircle } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ToastVariant = "success" | "error" | "warning" | "wallet" | "info";
export type ModalTone = "danger" | "wallet" | "brand";
export interface ToastOptions { title: string; subtitle?: string; variant?: ToastVariant; duration?: number }
export interface ConfirmOptions { title: string; message?: ReactNode; confirmLabel?: string; cancelLabel?: string; tone?: ModalTone }
export interface AlertOptions { title: string; message?: ReactNode; okLabel?: string; tone?: ModalTone }

/** `toast("message")` = success, `toast.error("message")` = error; also `.warning`, `.info`, `.wallet` and `.show({ title, subtitle, variant })`. A long message splits into a bold title and a lighter subtitle. */
export type ToastFn = ((message: string, variant?: ToastVariant) => void) & { error: (m: string) => void; warning: (m: string) => void; info: (m: string) => void; wallet: (m: string) => void; show: (o: ToastOptions) => void };
interface PopupApi { toast: ToastFn; confirm: (o: ConfirmOptions) => Promise<boolean>; alert: (o: AlertOptions) => Promise<void> }
const Ctx = createContext<PopupApi | null>(null);

const VARIANT: Record<ToastVariant, { badge: string; bar: string; Icon: typeof Check; role: "status" | "alert" }> = {
  success: { badge: "bg-emerald-500 text-white", bar: "bg-emerald-500", Icon: Check, role: "status" },
  error: { badge: "bg-red-600 text-white", bar: "bg-red-600", Icon: XCircle, role: "alert" },
  warning: { badge: "bg-amber-500 text-white", bar: "bg-amber-500", Icon: AlertTriangle, role: "alert" },
  wallet: { badge: "bg-gradient-to-br from-[#E3BE5C] to-[#B8860B] text-[#3B2A00]", bar: "bg-[#C9A24A]", Icon: Wallet, role: "status" },
  info: { badge: "bg-sky-500 text-white", bar: "bg-sky-500", Icon: Info, role: "status" },
};
const TONE: Record<ModalTone, { badge: string; btn: string; Icon: typeof Trash2; ring: string }> = {
  danger: { badge: "bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300", btn: "bg-red-600 hover:bg-red-700 text-white", Icon: Trash2, ring: "ring-red-500/20" },
  wallet: { badge: "bg-gradient-to-br from-[#F5E3A6] to-[#E3BE5C] text-[#3B2A00]", btn: "bg-gradient-to-r from-[#B8860B] to-[#D4A72C] hover:brightness-105 text-[#2B1D00]", Icon: Wallet, ring: "ring-[#E3BE5C]/30" },
  brand: { badge: "bg-[#D12014]/10 text-[#D12014] dark:bg-[#D12014]/25 dark:text-red-200", btn: "bg-[#D12014] hover:bg-[#A91400] text-white", Icon: CircleHelp, ring: "ring-[#D12014]/20" },
};

/** "Saved. They apply to the next send." -> title "Saved", subtitle "They apply to the next send." */
function split(message: string): { title: string; subtitle?: string } {
  const m = message.trim(), i = m.search(/[.!?](\s|$)/);
  if (i > 0 && i < m.length - 1 && i <= 80) return { title: m.slice(0, i + (m[i] === "." ? 0 : 1)), subtitle: m.slice(i + 1).trim() || undefined };
  return { title: m };
}

interface ToastItem extends Required<Pick<ToastOptions, "title" | "variant" | "duration">> { id: number; subtitle?: string }
interface ModalItem { id: number; kind: "confirm" | "alert"; title: string; message?: ReactNode; confirmLabel: string; cancelLabel: string; tone: ModalTone; resolve: (v: boolean) => void }
let counter = 0;

function ToastCard({ t, onDone }: { t: ToastItem; onDone: (id: number) => void }) {
  const v = VARIANT[t.variant], [paused, setPaused] = useState(false);
  const left = useRef(t.duration), started = useRef(0), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const run = useCallback(() => { started.current = Date.now(); timer.current = setTimeout(() => onDone(t.id), left.current); }, [onDone, t.id]);
  useEffect(() => { run(); return () => { if (timer.current) clearTimeout(timer.current); }; }, [run]);
  const pause = () => { if (timer.current) clearTimeout(timer.current); left.current = Math.max(400, left.current - (Date.now() - started.current)); setPaused(true); };
  const resume = () => { setPaused(false); run(); };
  return (
    <motion.div layout initial={{ opacity: 0, y: 18, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40, scale: 0.96 }} transition={{ type: "spring", stiffness: 420, damping: 32 }}
      role={v.role} data-toast={t.variant} onPointerEnter={pause} onPointerLeave={resume} onFocus={pause} onBlur={resume}
      className="pointer-events-auto relative w-full overflow-hidden rounded-2xl border border-white/60 bg-white/85 shadow-[0_18px_40px_-14px_rgba(15,23,42,0.45)] ring-1 ring-black/5 backdrop-blur-xl sm:w-[22rem] dark:border-white/10 dark:bg-[#17181C]/85 dark:ring-white/10">
      <div className="flex items-start gap-3 p-3 pr-2">
        <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-sm", v.badge)} aria-hidden="true"><v.Icon className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1 py-0.5"><p className="text-sm leading-snug font-bold text-slate-900 dark:text-white">{t.title}</p>{t.subtitle && <p className="mt-0.5 text-xs leading-snug text-slate-600 dark:text-slate-300">{t.subtitle}</p>}</div>
        <button type="button" onClick={() => onDone(t.id)} aria-label="Dismiss notification" className="no-touch inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-900/5 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"><X className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      <span aria-hidden="true" className={cn("popup-progress absolute right-0 bottom-0 left-0 h-[3px] origin-left", v.bar)} style={{ animationDuration: `${t.duration}ms`, animationPlayState: paused ? "paused" : "running" }} />
    </motion.div>
  );
}

function Modal({ m, onClose }: { m: ModalItem; onClose: (v: boolean) => void }) {
  const tone = TONE[m.tone], calm = useReducedMotion(), cancelRef = useRef<HTMLButtonElement>(null), okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { (m.tone === "danger" && m.kind === "confirm" ? cancelRef : okRef).current?.focus(); }, [m]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(false); }
      if (e.key === "Tab") { const f = [cancelRef.current, okRef.current].filter(Boolean) as HTMLElement[]; if (!f.length) return; const i = f.indexOf(document.activeElement as HTMLElement); e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); } // keep focus inside the dialog
    };
    document.addEventListener("keydown", key, true); return () => document.removeEventListener("keydown", key, true);
  }, [onClose]);
  const spring = calm ? { duration: 0 } : { type: "spring" as const, stiffness: 380, damping: 28 };
  return (
    <motion.div className="fixed inset-0 z-[1090] flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-md sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: calm ? 0 : 0.18 }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(false); }}>
      <motion.div role={m.kind === "alert" || m.tone === "danger" ? "alertdialog" : "dialog"} aria-modal="true" aria-labelledby={`pop-t-${m.id}`} aria-describedby={m.message ? `pop-d-${m.id}` : undefined} data-popup={m.kind}
        initial={calm ? false : { opacity: 0, y: 36, scale: 0.94 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={calm ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }} transition={spring}
        className={cn("w-full max-w-md rounded-t-3xl border border-white/60 bg-white/90 p-5 shadow-[0_30px_70px_-20px_rgba(15,23,42,0.55)] ring-1 backdrop-blur-xl sm:rounded-3xl sm:p-6 dark:border-white/10 dark:bg-[#17181C]/92", tone.ring)}>
        <div className="flex items-start gap-4">
          <span className={cn("flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-inner", tone.badge)} aria-hidden="true"><tone.Icon className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1 pt-0.5"><h2 id={`pop-t-${m.id}`} className="text-lg leading-tight font-extrabold text-slate-900 dark:text-white">{m.title}</h2>{m.message && <div id={`pop-d-${m.id}`} className="mt-1.5 text-sm leading-relaxed whitespace-pre-line text-slate-600 dark:text-slate-300">{m.message}</div>}</div>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          {m.kind === "confirm" && <button ref={cancelRef} type="button" onClick={() => onClose(false)} className="no-touch inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-800 transition-[transform,background-color] hover:bg-slate-50 active:scale-[0.97] dark:border-slate-600 dark:bg-transparent dark:text-slate-100 dark:hover:bg-white/5">{m.cancelLabel}</button>}
          <button ref={okRef} type="button" onClick={() => onClose(true)} data-popup-ok className={cn("no-touch inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-extrabold shadow-md transition-[transform,filter] active:scale-[0.97]", tone.btn)}>{m.confirmLabel}</button>
        </div>
      </motion.div>
    </motion.div>
  );
}

/** One provider for every notification: stacked glass toasts, and confirm / alert dialogs that replace the browser's window.confirm / window.alert. */
export function PopupProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]), [queue, setQueue] = useState<ModalItem[]>([]);
  const done = useCallback((id: number) => setToasts((l) => l.filter((x) => x.id !== id)), []);
  const toast = useMemo<ToastFn>(() => {
    const show = (o: ToastOptions) => { const id = ++counter, variant = o.variant ?? "success"; setToasts((l) => [...l.slice(-3), { id, title: o.title, subtitle: o.subtitle, variant, duration: o.duration ?? (variant === "error" || variant === "warning" ? 6000 : 4000) }]); };
    const fromMessage = (m: string, variant: ToastVariant) => { const s = split(m); show({ ...s, variant: variant === "success" && /wallet|₹/i.test(m) ? "wallet" : variant }); };
    return Object.assign((m: string, variant: ToastVariant = "success") => fromMessage(m, variant), { error: (m: string) => fromMessage(m, "error"), warning: (m: string) => fromMessage(m, "warning"), info: (m: string) => fromMessage(m, "info"), wallet: (m: string) => fromMessage(m, "wallet"), show });
  }, []);
  const open = useCallback((kind: ModalItem["kind"], o: ConfirmOptions & { okLabel?: string }) => new Promise<boolean>((resolve) => {
    setQueue((q) => [...q, { id: ++counter, kind, title: o.title, message: o.message, tone: o.tone ?? (kind === "alert" ? "brand" : "brand"), confirmLabel: kind === "alert" ? o.okLabel ?? "OK" : o.confirmLabel ?? "Confirm", cancelLabel: o.cancelLabel ?? "Cancel", resolve }]);
  }), []);
  const api = useMemo<PopupApi>(() => ({ toast, confirm: (o) => open("confirm", o), alert: async (o) => { await open("alert", { ...o, confirmLabel: o.okLabel }); } }), [toast, open]);
  const current = queue[0];
  const close = useCallback((v: boolean) => { setQueue((q) => { q[0]?.resolve(v); return q.slice(1); }); }, []);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-3 z-[1100] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:items-end">
        <AnimatePresence initial={false}>{toasts.map((t) => <ToastCard key={t.id} t={t} onDone={done} />)}</AnimatePresence>
      </div>
      <AnimatePresence>{current && <Modal key={current.id} m={current} onClose={close} />}</AnimatePresence>
    </Ctx.Provider>
  );
}

export function usePopup() {
  const c = useContext(Ctx);
  if (!c) throw new Error("usePopup must be used inside <PopupProvider>");
  return c;
}
/** Just the toast function (the long-standing API: toast(msg), toast.error(msg)). */
export const useToast = () => usePopup().toast;
