"use client";

import { MessageCircle, Send, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { COMPANY } from "@/lib/company";
import { GUIDE_CHIPS, GUIDE_GREETING, guideAnswer, NUDGES } from "@/lib/robo-guide";
import { waLink } from "@/lib/robo-kb";
import { useWallet } from "@/components/wallet/use-wallet";
import { formatPaise } from "@/lib/wallet-shared";
import { cn } from "@/lib/utils";
import { RoboBot, type BotMood } from "@/components/robo-bot";

interface Msg { id: number; from: "bot" | "me"; text: string; human?: boolean }

/** Floating Robo helper on every customer page: stacked above the WhatsApp button (never over it), with an instant offline knowledge base. */
export function AiRoboAssistant() {
  const path = usePathname();
  const onBook = path.startsWith("/book"); // on /book phones the sticky proof bar needs clearance
  const hidden = path === "/admin" || path.startsWith("/admin/") || /^\/(invitation|wedding)-cards\/invite\//.test(path);
  const [clickWave, setClickWave] = useState(false); // the robot waves for a moment when clicked
  const [open, setOpen] = useState(false), [hover, setHover] = useState(false), [thinking, setThinking] = useState(false);
  const [teaser, setTeaser] = useState(false), [teaserText, setTeaserText] = useState(NUDGES[0]), [input, setInput] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const seq = useRef(1), listRef = useRef<HTMLDivElement>(null), inputRef = useRef<HTMLInputElement>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { data: wallet } = useWallet(0, open); // live balance and prices, fetched only once the chat is opened

  useEffect(() => { // helpful English nudge, shown every ~45 s while the chat is closed (stops for the visit once dismissed)
    let off = false, i = Math.floor(Math.random() * NUDGES.length), hide: ReturnType<typeof setTimeout>, next: ReturnType<typeof setTimeout>;
    try { off = sessionStorage.getItem("robo-teaser") === "1"; } catch { /* private mode */ }
    if (off) return;
    const cycle = () => { setTeaserText(NUDGES[i++ % NUDGES.length]); setTeaser(true); hide = setTimeout(() => setTeaser(false), 9000); next = setTimeout(cycle, 45000); };
    next = setTimeout(cycle, 4000);
    return () => { clearTimeout(hide); clearTimeout(next); };
  }, []);
  const dismissTeaser = () => { setTeaser(false); try { sessionStorage.setItem("robo-teaser", "1"); } catch { /* ignore */ } };

  useEffect(() => { if (open && msgs.length === 0) setMsgs([{ id: seq.current++, from: "bot", text: GUIDE_GREETING(wallet ? formatPaise(wallet.balancePaise) : null) }]); if (open) { dismissTeaser(); setTimeout(() => inputRef.current?.focus(), 60); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, [msgs, thinking]);
  useEffect(() => { if (!open) return; const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; document.addEventListener("keydown", esc); return () => document.removeEventListener("keydown", esc); }, [open]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const ask = (q: string) => {
    const text = q.trim(); if (!text || thinking) return;
    setMsgs((m) => [...m, { id: seq.current++, from: "me", text }]); setInput(""); setThinking(true);
    const r = guideAnswer(text, { signedIn: !!wallet, balancePaise: wallet?.balancePaise ?? null, imagePaise: wallet?.pricing.imagePaise ?? null, videoPaise: wallet?.pricing.videoPaise ?? null, unlockPaise: wallet?.pricing.defaultUnlockPaise ?? null });
    timer.current = setTimeout(() => { setThinking(false); setMsgs((m) => [...m, { id: seq.current++, from: "bot", text: r.text, human: r.human }]); }, 650);
  };

  if (hidden) return null;
  const mood: BotMood = thinking ? "thinking" : hover || open ? "happy" : "idle";
  const waving = hover || clickWave || (teaser && !open);
  const talking = open || thinking || (teaser && !open);
  return (
    <>
      {open && (
        <div role="dialog" aria-label="Chat with Robo" className={cn("robo-pop fixed z-[55] flex w-[min(23rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-[#131416]",
          onBook ? "right-3 bottom-[11.5rem] h-[min(32rem,calc(100dvh-13.5rem))] lg:right-5 lg:bottom-[6.75rem] lg:h-[min(32rem,calc(100dvh-9.5rem))]" : "right-3 bottom-[6.75rem] h-[min(32rem,calc(100dvh-9rem))] sm:right-5")}>
          <div className="flex items-center gap-2 bg-[#0A0B0D] px-3 py-2 text-white">
            <span className="flex h-10 w-9 shrink-0 items-center justify-center overflow-hidden"><RoboBot mood="happy" talk={thinking} size={28} shadow={false} /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">Robo Assistant</p><p className="truncate text-[11px] text-slate-300">{thinking ? "Thinking…" : "Online · Here to help"}</p></div>
            <a href={waLink()} target="_blank" rel="noopener noreferrer" data-robo-wa-header className="no-touch inline-flex h-11 shrink-0 items-center gap-1 rounded-lg bg-[#25D366] px-2.5 text-xs font-extrabold text-[#06371a] hover:brightness-95"><MessageCircle className="h-4 w-4" aria-hidden="true" /> WhatsApp</a>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close chat" className="no-touch inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-200 hover:bg-white/10"><X className="h-5 w-5" aria-hidden="true" /></button>
          </div>
          <div ref={listRef} role="log" aria-live="polite" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-3 text-sm">
            {msgs.map((m) => (
              <div key={m.id} className={cn("flex flex-col gap-1.5", m.from === "me" ? "items-end" : "items-start")}>
                <p className={cn("max-w-[88%] rounded-2xl px-3 py-2 leading-relaxed whitespace-pre-line", m.from === "me" ? "rounded-br-sm bg-[#D12014] text-white" : "rounded-bl-sm bg-slate-100 text-slate-900 dark:bg-white/10 dark:text-slate-100")}>{m.text}</p>
                {m.human && <a href={waLink()} target="_blank" rel="noopener noreferrer" data-robo-human className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#25D366] px-3 py-2 text-xs font-extrabold text-[#06371a] hover:brightness-95"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Chat on WhatsApp</a>}
              </div>
            ))}
            {thinking && <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm bg-slate-100 px-3 py-3 dark:bg-white/10" aria-label="Robo is typing" style={{ width: "fit-content" }}><span className="robo-dot h-1.5 w-1.5 rounded-full bg-slate-500" /><span className="robo-dot h-1.5 w-1.5 rounded-full bg-slate-500" /><span className="robo-dot h-1.5 w-1.5 rounded-full bg-slate-500" /></div>}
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
      <div className={cn("pointer-events-none fixed z-40", onBook ? "right-4 bottom-24 lg:right-5 lg:bottom-5" : "right-5 bottom-5")}>
        {teaser && !open && (
          <div role="status" className="robo-pop pointer-events-auto absolute top-1/2 right-[4.5rem] w-max max-w-[min(16rem,calc(100vw-7.5rem))] -translate-y-1/2 rounded-xl bg-white px-3 py-2 pr-8 text-sm font-semibold text-slate-900 shadow-lg ring-1 ring-slate-200 dark:bg-[#1A1B1E] dark:text-white dark:ring-slate-700">
            {teaserText}
            <button type="button" onClick={dismissTeaser} aria-label="Dismiss" className="no-touch absolute top-0 right-0 inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:text-slate-900"><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
            <span aria-hidden="true" className="absolute top-1/2 -right-1 h-2.5 w-2.5 -translate-y-1/2 rotate-45 bg-white ring-1 ring-slate-200 dark:bg-[#1A1B1E] dark:ring-slate-700" style={{ clipPath: "polygon(100% 0, 100% 100%, 0 0)" }} />
          </div>
        )}
        <button type="button" onClick={() => { setClickWave(true); setTimeout(() => setClickWave(false), 1800); setOpen((o) => !o); }} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}
          aria-label={open ? "Close Robo help chat" : "Open Robo help chat"} aria-expanded={open} data-robo-trigger
          className="no-touch group pointer-events-auto flex h-[5.25rem] w-16 items-end justify-center bg-transparent drop-shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95 focus-visible:rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D12014]">
          <RoboBot mood={mood} wave={waving} talk={talking} size={62} />
        </button>
      </div>
    </>
  );
}
