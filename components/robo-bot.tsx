"use client";

import { useId } from "react";

export type BotMood = "idle" | "happy" | "thinking";

/**
 * Robo Assistant: a glossy pearl-white and brushed-metal mini robot drawn as SVG with layered gradients and highlights. Everything moves with CSS transforms and
 * opacity only (see ".rb-" in globals.css): hover float, ground-shadow scale, double blinks, glances, head tilt, antenna and ear-pod glow, a waving hand and a voice
 * waveform on the visor. `mood` swaps the eyes (cyan idle, amber ^ ^ when happy), `wave` raises the hand, `talk` runs the waveform. Respects reduced motion.
 */
export function RoboBot({ mood = "idle", wave = false, talk = false, size = 64, shadow = true, className = "" }: { mood?: BotMood; wave?: boolean; talk?: boolean; size?: number; shadow?: boolean; className?: string }) {
  const u = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 100 130" width={size} height={Math.round(size * 1.3)} role="img" aria-label="Robo Assistant, the AI Ad Manager helper" data-robot data-mood={mood} data-wave={wave ? "1" : "0"} data-talk={talk ? "1" : "0"} className={`rb overflow-visible ${className}`}>
      <defs>
        <radialGradient id={`${u}p`} cx="35%" cy="25%" r="85%"><stop offset="0" stopColor="var(--rb-p0)" /><stop offset="0.55" stopColor="var(--rb-p1)" /><stop offset="1" stopColor="var(--rb-p2)" /></radialGradient>
        <linearGradient id={`${u}m`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--rb-m0)" /><stop offset="0.35" stopColor="var(--rb-m1)" /><stop offset="0.6" stopColor="var(--rb-m2)" /><stop offset="1" stopColor="var(--rb-m3)" /></linearGradient>
        <linearGradient id={`${u}v`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#262B38" /><stop offset="1" stopColor="#07090D" /></linearGradient>
        <radialGradient id={`${u}e`} cx="50%" cy="40%" r="60%"><stop offset="0" stopColor="#FFFFFF" /><stop offset="0.35" stopColor="var(--rb-eye)" /><stop offset="1" stopColor="var(--rb-eye)" stopOpacity="0.55" /></radialGradient>
        <radialGradient id={`${u}h`} cx="35%" cy="30%" r="80%"><stop offset="0" stopColor="var(--rb-h0)" /><stop offset="1" stopColor="var(--rb-h1)" /></radialGradient>
      </defs>

      {shadow && <ellipse className="rb-shadow" cx="50" cy="123" rx="22" ry="3.6" fill="rgba(10,12,18,0.38)" />}

      <g className="rb-float">
        {/* torso */}
        <path d="M31 78 C31 70 38 66 50 66 C62 66 69 70 69 78 L67 100 C66 108 59 112 50 112 C41 112 34 108 33 100 Z" fill={`url(#${u}p)`} stroke="var(--rb-edge)" strokeWidth="0.8" />
        <path d="M34 88 C42 92 58 92 66 88 L66.4 94 C58 98 42 98 33.6 94 Z" fill={`url(#${u}m)`} opacity="0.95" />
        <circle className="rb-core" cx="50" cy="80" r="4.4" fill="var(--rb-eye)" /><circle cx="50" cy="80" r="2" fill="#FFFFFF" opacity="0.9" />
        <ellipse cx="42" cy="73" rx="6" ry="3" fill="#FFFFFF" className="rb-hl" transform="rotate(-18 42 73)" />
        {/* floating hands (no arms) */}
        <g className="rb-hand-l"><circle cx="22" cy="88" r="6.4" fill={`url(#${u}h)`} stroke="var(--rb-edge)" strokeWidth="0.8" /><ellipse cx="20" cy="85.5" rx="2.4" ry="1.4" fill="#fff" className="rb-hl" /><rect x="26" y="84" width="3" height="8" rx="1.5" fill={`url(#${u}m)`} opacity="0.7" /></g>
        <g className="rb-hand-r"><circle cx="79" cy="88" r="6.4" fill={`url(#${u}h)`} stroke="var(--rb-edge)" strokeWidth="0.8" /><ellipse cx="77" cy="85.5" rx="2.4" ry="1.4" fill="#fff" className="rb-hl" /><rect x="71" y="84" width="3" height="8" rx="1.5" fill={`url(#${u}m)`} opacity="0.7" /></g>

        {/* head */}
        <g className="rb-head">
          <circle className="rb-pod" cx="17" cy="44" r="6.2" fill="var(--rb-eye)" opacity="0.5" /><rect x="11" y="38" width="9" height="12" rx="4.5" fill={`url(#${u}m)`} stroke="var(--rb-edge2)" strokeWidth="0.6" /><circle cx="15.5" cy="44" r="1.8" fill="var(--rb-eye)" className="rb-pod" />
          <circle className="rb-pod" cx="83" cy="44" r="6.2" fill="var(--rb-eye)" opacity="0.5" /><rect x="80" y="38" width="9" height="12" rx="4.5" fill={`url(#${u}m)`} stroke="var(--rb-edge2)" strokeWidth="0.6" /><circle cx="84.5" cy="44" r="1.8" fill="var(--rb-eye)" className="rb-pod" />
          <line x1="50" y1="21" x2="50" y2="10" stroke="var(--rb-edge)" strokeWidth="2" strokeLinecap="round" />
          <g className="rb-ant"><circle cx="50" cy="8" r="4.6" fill="var(--rb-eye)" opacity="0.35" /><circle cx="50" cy="8" r="2.8" fill="var(--rb-eye)" /><circle cx="49" cy="7" r="0.9" fill="#fff" /></g>
          <rect x="16" y="20" width="68" height="48" rx="22" fill={`url(#${u}p)`} stroke="var(--rb-edge)" strokeWidth="0.9" />
          <ellipse cx="35" cy="27" rx="15" ry="4.4" fill="#FFFFFF" className="rb-hl" transform="rotate(-8 35 27)" />
          {/* visor */}
          <rect x="22" y="29" width="56" height="32" rx="15" fill={`url(#${u}v)`} stroke="var(--rb-visor-edge)" strokeWidth="1" />
          <path d="M28 33 C40 30 60 30 72 33" fill="none" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="1.6" strokeLinecap="round" />
          <g className="rb-glance">
            <g className="rb-eyes-open">
              <ellipse className="rb-eye" cx="38" cy="43" rx="5.4" ry="6.6" fill={`url(#${u}e)`} /><ellipse className="rb-eye r" cx="62" cy="43" rx="5.4" ry="6.6" fill={`url(#${u}e)`} />
            </g>
            <g className="rb-eyes-happy" fill="none" stroke="var(--rb-eye)" strokeWidth="3.2" strokeLinecap="round"><path d="M32.5 46 q5.5 -9 11 0" /><path d="M56.5 46 q5.5 -9 11 0" /></g>
          </g>
          {/* voice waveform */}
          <g className="rb-wave" transform="translate(50 55)">
            {[-8, -4, 0, 4, 8].map((x, i) => <rect key={x} className={`rb-bar b${i}`} x={x - 1} y="-3" width="2" height="6" rx="1" fill="var(--rb-eye)" />)}
          </g>
          <circle cx="26.5" cy="55" r="2" fill="#FF8FA3" opacity="0.5" /><circle cx="73.5" cy="55" r="2" fill="#FF8FA3" opacity="0.5" />
        </g>
      </g>
    </svg>
  );
}
