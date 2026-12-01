"use client";

import { motion, useReducedMotion } from "framer-motion";

/** A compact metallic gold ₹ coin that turns slowly around its vertical axis (static when reduced motion is on). */
export function GoldCoin({ size = 18, seconds = 4.5 }: { size?: number; seconds?: number }) {
  const reduce = useReducedMotion();
  return (
    <span aria-hidden="true" className="inline-block shrink-0" style={{ perspective: 300, width: size, height: size }}>
      <motion.span className="block" style={{ width: size, height: size, transformStyle: "preserve-3d", willChange: "transform" }} animate={reduce ? undefined : { rotateY: 360 }} transition={{ duration: seconds, ease: "linear", repeat: Infinity }}>
        <span className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full border border-[#FFE08A] font-extrabold text-[#5A3A00]" style={{ fontSize: size * 0.58, lineHeight: 1, background: "conic-gradient(from 210deg,#FFF3C4,#F2B632,#B8860B,#FFE08A,#F2B632,#FFF3C4)", boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,0.3), 0 1px 4px rgba(184,134,11,0.5)" }}>
          ₹
          <span className="absolute inset-0" style={{ background: "linear-gradient(115deg, transparent 32%, rgba(255,255,255,0.75) 48%, transparent 62%)" }} />
        </span>
      </motion.span>
    </span>
  );
}
