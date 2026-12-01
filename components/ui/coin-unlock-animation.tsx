"use client";

import { motion, useReducedMotion } from "framer-motion";
import { Lock, LockOpen } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

const COINS = 16;
const DURATION = 2.4; // seconds the whole show lasts

/** A short metallic coin-clink + chime. Never throws: audio may be blocked, unsupported, or muted by the browser. */
export function playCoinSound() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    void ctx.resume?.().catch(() => {});
    const t0 = ctx.currentTime;
    const ring = (freq: number, at: number, vol: number, len: number) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "triangle"; o.frequency.setValueAtTime(freq, t0 + at);
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
      o.connect(g).connect(ctx.destination); o.start(t0 + at); o.stop(t0 + at + len + 0.05);
    };
    // A few staggered clinks, then a soft rising chime.
    [0, 0.07, 0.15, 0.24].forEach((at, i) => { ring(2093 + i * 220, at, 0.07, 0.18); ring(3136 + i * 180, at, 0.035, 0.12); });
    [1318.5, 1568, 2093].forEach((f, i) => ring(f, 0.4 + i * 0.11, 0.06, 0.7));
    setTimeout(() => { try { void ctx.close(); } catch { /* ignore */ } }, 2000);
  } catch { /* audio is a nicety */ }
}

/** Where the coins fly to: the header wallet pill when it is on screen, otherwise the top-right corner. */
function targetPoint() {
  const el = document.querySelector("[data-wallet-pill]");
  const r = el?.getBoundingClientRect();
  if (r && r.width > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  return { x: window.innerWidth - 90, y: 36 };
}

interface Shot { id: number; dx: number; dy: number; peak: number; delay: number; spin: number; size: number; tx: number; ty: number }

/**
 * Celebratory unlock / spend animation: gold ₹ coins with a 3D Y-axis spin burst up and arc toward the wallet pill, a 🔒 → 🔓 emblem and a floating
 * "-₹29" pill. Bump `run` (e.g. a counter) to play it. Only `transform` and `opacity` are animated. Reduced motion gets a quiet golden glow instead.
 */
export function CoinUnlockAnimation({ run, label, sound = true }: { run: number; label?: string; sound?: boolean }) {
  const reduce = useReducedMotion();
  const [show, setShow] = useState<{ key: number; shots: Shot[] } | null>(null);

  useEffect(() => {
    if (!run) return;
    const t = targetPoint(), cx = window.innerWidth / 2, cy = window.innerHeight / 2;
    const shots: Shot[] = Array.from({ length: COINS }, (_, i) => {
      const a = (i / COINS) * Math.PI * 2 + Math.random() * 0.4;
      const r = 90 + Math.random() * 130;
      return { id: i, dx: Math.cos(a) * r, dy: Math.sin(a) * r * 0.7 - 60, peak: 60 + Math.random() * 90, delay: i * 0.045, spin: 720 + Math.round(Math.random() * 3) * 360, size: 30 + Math.round(Math.random() * 14), tx: t.x - cx, ty: t.y - cy };
    });
    setShow({ key: run, shots });
    if (sound && !reduce) playCoinSound();
    const end = setTimeout(() => setShow(null), DURATION * 1000 + COINS * 45 + 200);
    return () => clearTimeout(end);
  }, [run]); // eslint-disable-line react-hooks/exhaustive-deps

  const flight = useMemo(() => show?.shots ?? [], [show]);
  if (!show) return null;
  return (
    <div key={show.key} aria-hidden="true" data-coin-animation className="pointer-events-none fixed inset-0 z-[1000] flex items-center justify-center overflow-hidden" style={{ perspective: 900 }}>
      {/* Warm golden glow (also the whole show for reduced motion) */}
      <motion.div className="absolute h-72 w-72 rounded-full" style={{ background: "radial-gradient(circle, rgba(255,214,102,0.75), rgba(255,184,0,0.25) 45%, transparent 70%)" }} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: [0, 1, 0], scale: [0.4, 1.15, 1.4] }} transition={{ duration: reduce ? 1.4 : 1.8, ease: "easeOut" }} />

      {/* Lock → unlock emblem */}
      <motion.div className="relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-[#FFE08A] shadow-[0_0_40px_rgba(255,190,40,0.7)]" style={{ background: "linear-gradient(145deg,#FFE9A8,#E3A91B 55%,#9A6A00)" }} initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: [0, 1, 1, 0], scale: [0.5, 1.1, 1, 1.15] }} transition={{ duration: 2, times: [0, 0.18, 0.75, 1], ease: "easeOut" }}>
        <motion.span className="absolute text-[#3B2A00]" initial={{ opacity: 1, rotate: 0 }} animate={{ opacity: [1, 1, 0], rotate: [0, -14, 14] }} transition={{ duration: 0.7, times: [0, 0.7, 1] }}><Lock className="h-10 w-10" strokeWidth={2.4} /></motion.span>
        <motion.span className="absolute text-[#3B2A00]" initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: [0, 0, 1], scale: [0.6, 0.6, 1.1] }} transition={{ duration: 0.9, times: [0, 0.6, 1] }}><LockOpen className="h-10 w-10" strokeWidth={2.4} /></motion.span>
      </motion.div>

      {/* -₹29 pill */}
      <motion.div className="absolute rounded-full border border-[#FFE08A] px-5 py-2 text-lg font-extrabold text-[#3B2A00] shadow-[0_8px_30px_rgba(255,190,40,0.55)]" style={{ background: "linear-gradient(135deg,#FFF3C4,#F2B632 60%,#C98F0A)", marginTop: -120 }} initial={{ opacity: 0, y: 10, scale: 0.7 }} animate={{ opacity: [0, 1, 1, 0], y: [10, -4, -8, -34], scale: [0.7, 1.1, 1, 1] }} transition={{ duration: 2.2, times: [0, 0.18, 0.7, 1], ease: "easeOut" }}>🔓 Unlocked!</motion.div>
      {label && (
        <motion.div className="absolute rounded-full border border-[#FFE08A] px-4 py-1.5 text-base font-extrabold text-[#3B2A00] shadow-lg" style={{ background: "linear-gradient(135deg,#FFE9A8,#F2B632)" }} initial={{ opacity: 0, y: 40, scale: 0.8 }} animate={{ opacity: [0, 1, 1, 0], y: [40, 62, 50, 6], scale: [0.8, 1.05, 1, 1] }} transition={{ duration: 2.2, times: [0, 0.2, 0.65, 1], ease: "easeOut" }}>{label}</motion.div>
      )}

      {/* Spinning coins */}
      {!reduce && flight.map((c) => (
        <motion.div
          key={c.id} className="absolute"
          style={{ width: c.size, height: c.size, transformStyle: "preserve-3d", willChange: "transform, opacity" }}
          initial={{ x: 0, y: 0, scale: 0.2, opacity: 0, rotateY: 0 }}
          animate={{ x: [0, c.dx, c.tx], y: [0, c.dy - c.peak, c.ty], scale: [0.2, 1, 0.55], opacity: [0, 1, 1, 0], rotateY: [0, c.spin] }}
          transition={{ duration: DURATION, delay: c.delay, times: [0, 0.4, 1], ease: ["easeOut", "easeIn"], opacity: { duration: DURATION, delay: c.delay, times: [0, 0.1, 0.85, 1] }, rotateY: { duration: DURATION, delay: c.delay, ease: "linear" } }}
        >
          <span className="flex h-full w-full items-center justify-center rounded-full border border-[#8A5A00]/70 font-extrabold text-[#5A3A00] shadow-[0_2px_8px_rgba(120,80,0,0.45)]" style={{ fontSize: c.size * 0.55, background: "conic-gradient(from 210deg,#FFF3C4,#F2B632,#B8860B,#FFE08A,#F2B632,#FFF3C4)", boxShadow: "inset 0 0 0 3px rgba(255,255,255,0.25), 0 2px 8px rgba(120,80,0,0.45)" }}>
            ₹
            {/* specular shine */}
            <span className="absolute inset-0 rounded-full" style={{ background: "linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.75) 48%, transparent 62%)" }} />
          </span>
        </motion.div>
      ))}
    </div>
  );
}
