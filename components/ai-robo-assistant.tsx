"use client";

import { MessageCircle, RotateCcw, Send, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { COMPANY } from "@/lib/company";
import { GUIDE_CHIPS, GUIDE_GREETING, guideAnswer, NUDGES } from "@/lib/robo-guide";
import { waLink } from "@/lib/robo-kb";
import type { AssistantSnapshot } from "@/lib/assistant-shared";
import { formatPaise } from "@/lib/wallet-shared";
import { cn } from "@/lib/utils";
import { RoboBot, type BotMood } from "@/components/robo-bot";

interface Msg { id: number; from: "bot" | "me"; text: string; human?: boolean; phone?: string }

/** Floating Robo helper on every customer page: stacked above the WhatsApp button (never over it), with an instant offline knowledge base. */
export function AiRoboAssistant() {
  const path = usePathname();
  const onBook = path.startsWith("/book"); // on /book phones the sticky proof bar needs clearance
  const hidden = path === "/admin" || path.startsWith("/admin/") || /^\/(invitation|wedding)-cards\/invite\//.test(path);
  const [clickWave, setClickWave] = useState(false); // the robot waves for a moment when clicked
  const [open, setOpen] = useState(false), [hover, setHover] = useState(false), [thinking, setThinking] = useState(false);
  const [teaser, setTeaser] = useState(false), [teaserText, setTeaserText] = useState(NUDGES[0]), [input, setInput] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const greeted = useRef(false), busy = useRef(false), seq = useRef(1), listRef = useRef<HTMLDivElement>(null), inputRef = useRef<HTMLInputElement>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ── Drag to reposition: default is the bottom-right corner; a press that moves more than 5 px drags the robot (clamped inside the viewport), anything less is a click. ──
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null), [dragging, setDragging] = useState(false), [vp, setVp] = useState({ w: 1280, h: 800 });
  const btnRef = useRef<HTMLButtonElement>(null), drag = useRef<{ px: number; py: number; ox: number; oy: number; moved: boolean } | null>(null), last = useRef<{ x: number; y: number } | null>(null), suppress = useRef(false);
  const boxSize = () => { const r = btnRef.current?.getBoundingClientRect(); return { w: r?.width || 86, h: r?.height || 112 }; };
  const clampPos = (x: number, y: number) => { const { w, h } = boxSize(); return { x: Math.round(Math.min(Math.max(8, x), Math.max(8, window.innerWidth - w - 8))), y: Math.round(Math.min(Math.max(8, y), Math.max(8, window.innerHeight - h - 8))) }; };
  useEffect(() => {
    const sync = () => { setVp({ w: window.innerWidth, h: window.innerHeight }); setPos((p) => (p ? clampPos(p.x, p.y) : p)); };
    sync();
    try { const raw = sessionStorage.getItem("robo-pos"); if (raw) { const q = JSON.parse(raw) as { x: number; y: number }; if (Number.isFinite(q.x) && Number.isFinite(q.y)) setPos(clampPos(q.x, q.y)); } } catch { /* private mode */ }
    window.addEventListener("resize", sync); return () => window.removeEventListener("resize", sync);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const resetPos = () => { setPos(null); try { sessionStorage.removeItem("robo-pos"); } catch { /* ignore */ } };
  const onDown = (e: React.PointerEvent<HTMLButtonElement>) => { if (e.button !== 0) return; const r = e.currentTarget.getBoundingClientRect(); drag.current = { px: e.clientX, py: e.clientY, ox: r.left, oy: r.top, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); };
  const onMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current; if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.px, e.clientY - d.py) <= 5) return;
    if (!d.moved) { d.moved = true; setDragging(true); setTeaser(false); }
    const p = clampPos(d.ox + e.clientX - d.px, d.oy + e.clientY - d.py); last.current = p; setPos(p);
  };
  const onUp = () => {
    const d = drag.current; drag.current = null;
    if (d?.moved) { suppress.current = true; setTimeout(() => { suppress.current = false; }, 0); setDragging(false); try { if (last.current) sessionStorage.setItem("robo-pos", JSON.stringify(last.current)); } catch { /* ignore */ } }
  };
  /** Reads the live site snapshot (prices, templates, rate cards, offers, your wallet) straight from the database. Never cached, so admin changes show immediately. */
  const loadSnap = async (): Promise<AssistantSnapshot | null> => {
    try { const r = await fetch("/api/assistant", { cache: "no-store", signal: AbortSignal.timeout(5000) }); if (r.ok) { return (await r.json()) as AssistantSnapshot; } } catch { /* offline: the answer says the live rate isn't available */ }
    return null;
  };

  useEffect(() => { // helpful English nudge, shown every ~45 s while the chat is closed (stops for the visit once dismissed)
    let off = false, i = Math.floor(Math.random() * NUDGES.length), hide: ReturnType<typeof setTimeout>, next: ReturnType<typeof setTimeout>;
    try { off = sessionStorage.getItem("robo-teaser") === "1"; } catch { /* private mode */ }
    if (off) return;
    const cycle = () => { setTeaserText(NUDGES[i++ % NUDGES.length]); setTeaser(true); hide = setTimeout(() => setTeaser(false), 9000); next = setTimeout(cycle, 45000); };
    next = setTimeout(cycle, 4000);
    return () => { clearTimeout(hide); clearTimeout(next); };
  }, []);
  const dismissTeaser = () => { setTeaser(false); try { sessionStorage.setItem("robo-teaser", "1"); } catch { /* ignore */ } };

  useEffect(() => { // on every open: refresh the live snapshot, then greet (with the live balance when signed in)
    if (!open) return;
    dismissTeaser(); setTimeout(() => inputRef.current?.focus(), 60);
    let off = false;
    // greeting is prepended, so a chip tapped before it loads still gets it above
    void loadSnap().then((sn) => { if (!off) { if (greeted.current) return; greeted.current = true; const hello: Msg = { id: seq.current++, from: "bot", text: GUIDE_GREETING(sn?.user?.balancePaise != null ? formatPaise(sn.user.balancePaise) : null) }; setMsgs((m) => [hello, ...m]); } });
    return () => { off = true; };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, [msgs, thinking]); // scrolls as soon as the typing bubble appears and again for the reply
  useEffect(() => { if (!open) return; const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc); }, [open]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Mirror the user's language and script: instant built-in answers for common questions, the model (/api/assistant) for everything else, and the
  // built-in knowledge base again if the model is unavailable.
  const ask = async (q: string) => {
    const text = q.trim(); if (!text || busy.current) return;
    busy.current = true; // typing starts first, for typed input and quick chips alike, before any local or server answer is computed
    const history = msgs.slice(-6).map((m) => ({ from: m.from, text: m.text.slice(0, 600) }));
    setMsgs((m) => [...m, { id: seq.current++, from: "me", text }]); setInput(""); setThinking(true);
    const minDelay = new Promise<void>((r) => setTimeout(r, 1100)); // the typing bubble always shows for at least 1.1 s
    const answer = async () => {
      // Fresh live snapshot for every question (also for signed-out visitors): nothing is remembered from an earlier answer.
      const sn = (await loadSnap()) ?? null;
      const ctx = { signedIn: !!sn?.user, balancePaise: sn?.user?.balancePaise ?? null, imagePaise: sn?.pricing?.imagePaise ?? null, videoPaise: sn?.pricing?.videoPaise ?? null, unlockPaise: sn?.pricing?.unlockPaise ?? null, snap: sn };
      const local = guideAnswer(text, ctx);
      let reply = local.text, human = local.human;
      if (!(local.confident && local.localized)) {
        try {
          const res = await fetch("/api/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text, history }), signal: AbortSignal.timeout(14000) });
          const j = (await res.json().catch(() => ({}))) as { reply?: string; human?: boolean };
          if (res.ok && j.reply) { reply = j.reply; human = !!j.human; }
        } catch { /* offline or slow: the built-in reply stands */ }
      }
      return { reply, human, phone: sn?.contact.phone };
    };
    try {
      const [r] = await Promise.all([answer(), minDelay]);
      setMsgs((m) => [...m, { id: seq.current++, from: "bot", text: r.reply, human: r.human, phone: r.phone }]);
    } finally { setThinking(false); busy.current = false; }
  };

  if (hidden) return null;
  const mood: BotMood = thinking ? "thinking" : hover || open ? "happy" : "idle";
  const waving = hover || clickWave || (teaser && !open);
  const talking = open || thinking || (teaser && !open);
  // Where the chat and the speech bubble go when the robot has been moved: beside / above / below it, flipping to whichever side has room.
  const place = pos && open ? (() => {
    const { w, h } = boxSize(), cw = Math.min(368, vp.w - 24), left = Math.min(Math.max(pos.x + w - cw, 12), Math.max(12, vp.w - cw - 12));
    const above = pos.y - 22, below = vp.h - (pos.y + h) - 22, want = Math.min(512, vp.h - 24), up = above >= want || above >= below;
    const ch = Math.max(220, Math.min(want, up ? above : below)), top = Math.max(12, Math.min(up ? pos.y - 10 - ch : pos.y + h + 10, vp.h - ch - 12));
    return { left, top, width: cw, height: ch } as React.CSSProperties;
  })() : null;
  const bubbleLeft = !pos || pos.x > vp.w - pos.x - boxSize().w;
  return (
    <>
      {open && (
        <div role="dialog" aria-label="Chat with Robo" className={cn("robo-pop fixed z-[55] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#131416]",
          place ? "" : cn("w-[min(23rem,calc(100vw-1.5rem))]", onBook ? "right-3 bottom-[14rem] h-[min(32rem,calc(100dvh-16rem))] lg:right-5 lg:bottom-[8.75rem] lg:h-[min(32rem,calc(100dvh-11.5rem))]" : "right-3 bottom-[8.75rem] h-[min(32rem,calc(100dvh-11.5rem))] sm:right-5"))} style={place ?? undefined}>
          <div className="flex items-center gap-1.5 bg-[#0A0B0D] px-2.5 py-2 text-white">
            <span className="flex h-10 w-9 shrink-0 items-center justify-center overflow-hidden"><RoboBot mood="happy" talk={thinking} size={28} shadow={false} className="rb-pearl" /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">Robo Assistant</p><p className="truncate text-[11px] text-slate-300">{thinking ? "Thinking…" : "Online · Here to help"}</p></div>
            <a href={waLink()} target="_blank" rel="noopener noreferrer" data-robo-wa-header aria-label="Chat with our team on WhatsApp" title="WhatsApp" className="no-touch inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-[#25D366] text-[#06371a] hover:brightness-95"><MessageCircle className="h-5 w-5" aria-hidden="true" /></a>
            {pos && <button type="button" onClick={resetPos} aria-label="Move Robo back to the bottom-right corner" title="Reset position" className="no-touch inline-flex h-11 w-10 shrink-0 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10"><RotateCcw className="h-4 w-4" aria-hidden="true" /></button>}
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="no-touch inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10"><X className="h-5 w-5" aria-hidden="true" /></button>
          </div>
          <div ref={listRef} role="log" aria-live="polite" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-3 text-sm">
            {msgs.map((m) => (
              <div key={m.id} className={cn("flex flex-col gap-1.5", m.from === "me" ? "items-end" : "items-start")}>
                <p className={cn("max-w-[88%] rounded-2xl px-3 py-2 leading-relaxed whitespace-pre-line", m.from === "me" ? "rounded-br-sm bg-[#D12014] text-white" : "rounded-bl-sm bg-slate-100 text-slate-900 dark:bg-white/10 dark:text-slate-100")}>{m.text}</p>
                {m.human && <a href={m.phone ? `https://wa.me/${m.phone.replace(/\D/g, "")}?text=${encodeURIComponent("Hello, I need help with AI Ad Manager.")}` : waLink()} target="_blank" rel="noopener noreferrer" data-robo-human className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-xs font-extrabold text-[#06371a] hover:brightness-95"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Chat on WhatsApp</a>}
              </div>
            ))}
            {thinking && <div className="flex items-end gap-2" role="status" aria-label="Robo is typing"><span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#0A0B0D]"><RoboBot mood="thinking" talk size={20} shadow={false} className="rb-pearl" /></span><div className="flex min-h-9 items-center gap-2 rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-2 dark:bg-white/10"><span className="flex items-center gap-1" aria-hidden="true">{[0, 1, 2].map((n) => <span key={n} className="inline-block h-2 w-2 rounded-full bg-slate-600 dark:bg-slate-300" style={{ animation: "robo-dots 1s infinite", animationDelay: `${n * 0.15}s` }} />)}</span><span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Typing…</span></div></div>}
          </div>
          <div className="flex gap-1.5 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Quick questions">
            {GUIDE_CHIPS.map((c) => <button key={c.label} type="button" onClick={() => ask(c.q)} disabled={thinking} className="no-touch min-h-11 shrink-0 rounded-full border border-slate-300 px-3 text-xs font-bold whitespace-nowrap text-slate-800 hover:border-[#D12014] hover:text-[#D12014] disabled:opacity-50 dark:border-slate-600 dark:text-slate-100">{c.label}</button>)}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="flex items-center gap-2 border-t border-slate-200 px-3 py-2 dark:border-slate-700">
            <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} maxLength={200} aria-label="Ask Robo a question" placeholder="Ask about your wallet, Studio or ads…" className="h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
            <button type="submit" disabled={thinking || !input.trim()} aria-label="Send question" className="no-touch inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#D12014] text-white hover:bg-[#A91400] disabled:opacity-50"><Send className="h-4 w-4" aria-hidden="true" /></button>
          </form>
          <div className="space-y-1 border-t border-slate-200 px-3 py-2 dark:border-slate-700">
            <a href={waLink()} target="_blank" rel="noopener noreferrer" data-robo-wa-footer className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-3 py-2 text-sm font-extrabold text-[#06371a] hover:brightness-95"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Chat on WhatsApp · +91 99617 74455</a>
            <p className="text-center text-[10.5px] text-slate-600 dark:text-slate-300">Or email <a className="font-bold underline" href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a> · <a className="font-bold whitespace-nowrap underline" href={`tel:${COMPANY.phones[1].tel}`}>{COMPANY.phones[1].display}</a></p>
          </div>
        </div>
      )}
      <div className={cn("pointer-events-none fixed z-40", !pos && (onBook ? "right-4 bottom-24 lg:right-5 lg:bottom-5" : "right-5 bottom-5"))} style={pos ? { left: pos.x, top: pos.y } : undefined}>
        {teaser && !open && !dragging && (
          <div role="status" className={cn(bubbleLeft ? "right-[calc(100%+0.75rem)]" : "left-[calc(100%+0.75rem)]", "robo-pop pointer-events-auto absolute top-1/2 w-max max-w-[min(16rem,calc(100vw-7.5rem))] -translate-y-1/2 rounded-xl bg-white px-3 py-2 pr-8 text-sm font-semibold text-slate-900 shadow-lg ring-1 ring-slate-200 dark:bg-[#1A1B1E] dark:text-white dark:ring-slate-700")}>
            {teaserText}
            <button type="button" onClick={dismissTeaser} aria-label="Dismiss" className="no-touch absolute top-0 right-0 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:text-slate-900"><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
            <span aria-hidden="true" className={cn("absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 bg-white ring-1 ring-slate-200 dark:bg-[#1A1B1E] dark:ring-slate-700", bubbleLeft ? "-right-1 rotate-45" : "-left-1 rotate-[225deg]")} style={{ clipPath: "polygon(100% 0, 100% 100%, 0 0)" }} />
          </div>
        )}
        <button ref={btnRef} type="button" onClick={() => { if (suppress.current) return; setClickWave(true); setTimeout(() => setClickWave(false), 1800); setOpen((o) => !o); }} onDoubleClick={resetPos}
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}
          aria-label={open ? "Close Robo help chat" : "Open Robo help chat. Drag to move, double-click to reset."} aria-expanded={open} data-robo-trigger title="Drag to move · double-click to reset"
          className={cn("no-touch group pointer-events-auto flex h-[99px] w-[76px] touch-none items-end justify-center bg-transparent transition-transform duration-150 select-none focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D12014] sm:h-[112px] sm:w-[86px]", dragging ? "scale-105 cursor-grabbing" : "cursor-grab hover:scale-105 active:scale-95")}>
          <RoboBot mood={mood} wave={waving || dragging} talk={talking} size={86} className="pointer-events-none h-full w-full" />
        </button>
      </div>
    </>
  );
}
