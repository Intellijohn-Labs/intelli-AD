"use client";

import { useReducedMotion } from "framer-motion";
import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const HOLD = [4000, 2200, 2200, 2200]; // logo, time, date, day
const FLIP_MS = 650;
const MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAY = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

/** The header logo badge: flips in 3D through Logo → live Time → Date → Day, then back. Same size and shape as the plain logo; transform-only animation. */
export function FlipLogo({ size, ring }: { size: number; ring: boolean }) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(0); // rotation target: every flip adds 180°
  const [m, setM] = useState(0); // which state is settled (content swaps only on the hidden face)
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    if (reduce) return;
    const t1 = setTimeout(() => setN((v) => v + 1), HOLD[m % 4]);
    const t2 = setTimeout(() => setM((v) => v + 1), HOLD[m % 4] + FLIP_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [m, reduce]);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const f = (s: number) => size * s;
  const info = (s: number): ReactNode => {
    const d = now ?? new Date(2000, 0, 1, 12, 0); // placeholder built from LOCAL parts so server (UTC) and browser (any zone) render identical text before mount
    const big = "font-extrabold leading-none tracking-tight text-white tabular-nums", small = "font-bold leading-none tracking-[0.18em] text-[#FF5A4D]";
    if (s === 1) { const h = d.getHours(), h12 = h % 12 || 12; return <><span className={big} style={{ fontSize: f(0.34) }}>{String(h12).padStart(2, "0")}:{String(d.getMinutes()).padStart(2, "0")}</span><span className={small} style={{ fontSize: f(0.2), marginTop: f(0.07) }}>{h < 12 ? "AM" : "PM"}</span></>; }
    if (s === 2) return <><span className={big} style={{ fontSize: f(0.46) }}>{String(d.getDate()).padStart(2, "0")}</span><span className={small} style={{ fontSize: f(0.21), marginTop: f(0.06) }}>{MON[d.getMonth()]}</span></>;
    return <><span className={small} style={{ fontSize: f(0.16), marginBottom: f(0.06) }}>TODAY</span><span className={big} style={{ fontSize: f(0.4) }}>{DAY[d.getDay()]}</span></>;
  };
  const face = (s: number): ReactNode => s % 4 === 0
    ? <Image src="/logo.png" alt="AI admanager" width={size} height={size} priority sizes={`${size}px`} className="h-full w-full rounded-xl object-contain" />
    : <div aria-hidden="true" className="flex h-full w-full flex-col items-center justify-center rounded-xl" style={{ background: "linear-gradient(145deg,#1A1B1F,#0A0B0D)", boxShadow: "inset 0 0 0 1.5px rgba(209,32,20,0.55)" }}>{info(s % 4)}</div>;

  if (reduce) return <div className={cn("rounded-xl", ring && "ring-1 ring-white/15")} style={{ width: size, height: size }}>{face(0)}</div>;
  const faceState = (fIdx: number) => (m % 2 === fIdx ? m : m + 1); // the hidden face already holds the next state
  const side = "absolute inset-0 [backface-visibility:hidden]";
  return (
    <div className={cn("rounded-xl", ring && "ring-1 ring-white/15")} style={{ width: size, height: size, perspective: 600 }}>
      <div className="relative h-full w-full" style={{ transformStyle: "preserve-3d", transform: `rotateY(${n * 180}deg)`, transition: `transform ${FLIP_MS}ms cubic-bezier(.4,.1,.2,1)`, willChange: "transform" }}>
        <div className={side}>{face(faceState(0))}</div>
        <div className={side} style={{ transform: "rotateY(180deg)" }}>{face(faceState(1))}</div>
      </div>
    </div>
  );
}
