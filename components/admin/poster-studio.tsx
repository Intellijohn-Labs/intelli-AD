"use client";

import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, ImagePlus, Layers, Loader2, Minus, Plus, Redo2, Trash2, Type, Undo2, Eye, EyeOff } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { Select } from "@/components/ui/field";
import { BOX_EFFECTS, EFFECTS, FONTS, layerCss, layerText, logoCss, REF_WIDTH, snapWeight, SWATCHES, WEIGHTS, type EffectKey, type FontKey, type LayerPatch, type PosterDesign } from "@/lib/campaign";
import { FONT_GROUPS, type LayerKind, type LogoControl } from "./poster-designer";

const NAMES: Record<LayerKind, string> = { to: "To: {Name}", footer: "Footer", logo: "Footer Logo" };
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const r1 = (n: number) => Math.round(n * 10) / 10;
const GUIDE = "#ff2d95"; // magenta snap guides, like Canva
const SNAP_PX = 7;
const MARGIN = 5; // safe margin, % of the poster
const PRESETS = [{ label: "Top-Left", x: 22, y: 7 }, { label: "Top-Center", x: 50, y: 7 }, { label: "Bottom-Left", x: 22, y: 93 }, { label: "Bottom-Center", x: 50, y: 93 }, { label: "Bottom-Right", x: 88, y: 93 }] as const;
const HANDLES = [["nw", "-top-1.5 -left-1.5 cursor-nwse-resize"], ["n", "-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize"], ["ne", "-top-1.5 -right-1.5 cursor-nesw-resize"], ["e", "top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize"], ["se", "-right-1.5 -bottom-1.5 cursor-nwse-resize"], ["s", "-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize"], ["sw", "-bottom-1.5 -left-1.5 cursor-nesw-resize"], ["w", "top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize"]] as const;
const bar = "inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700";
const barOn = "border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-100";
const sel8 = "h-8 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-white";

type Gesture =
  | { t: "move"; kind: LayerKind; dx: number; dy: number; w: number; h: number }
  | { t: "resize"; kind: LayerKind; cx: number; cy: number; d0: number; s0: number };

/**
 * Canva-style poster studio (94vw x 90vh): a contextual formatting bar, a left tool rail and an interactive canvas with a selection frame,
 * resize handles, magenta snap guides, double-click text editing, arrow-key nudging, undo / redo and zoom. It edits the very same design
 * state as the page (one source of truth), so the server render matches whatever you leave here.
 */
export function PosterStudio({ open, onClose, src, aspect, design, onChange, onReplace, sel, onSelect, sample, sampleRaw, samplePlace, sampleFromList, onSampleChange, logo }: {
  open: boolean; onClose: () => void; src: string; /** poster width / height */ aspect: number;
  design: PosterDesign; onChange: (k: LayerKind, p: LayerPatch) => void; /** Swaps the whole design (undo / redo). */ onReplace: (d: PosterDesign) => void;
  sel: LayerKind; onSelect: (k: LayerKind) => void;
  sample: string; sampleRaw: string; samplePlace: string; sampleFromList: boolean; onSampleChange: (v: string) => void; logo: LogoControl;
}) {
  const poster = useRef<HTMLDivElement>(null);
  const els = useRef<Partial<Record<LayerKind, HTMLElement | null>>>({});
  const gesture = useRef<Gesture | null>(null);
  const hist = useRef({ undo: [] as PosterDesign[], redo: [] as PosterDesign[], key: "", t: 0 });
  const [, tick] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [tab, setTab] = useState<"layers" | "text" | "align">("layers");
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const [editing, setEditing] = useState<LayerKind | null>(null);
  const [active, setActive] = useState<LayerKind | null>(null);
  const hasLogo = !!design.logo.path && !!logo.url;
  const live = useRef({ design, sel, editing, onChange, onClose, onReplace });
  live.current = { design, sel, editing, onChange, onClose, onReplace };

  /** Records the design before a change. Edits with the same key within 0.9 s (a slider, repeated clicks) share one undo step. */
  const snap = useCallback((key: string) => {
    const h = hist.current, now = Date.now();
    if (key !== h.key || now - h.t > 900) { h.undo.push(live.current.design); if (h.undo.length > 100) h.undo.shift(); h.redo = []; tick((n) => n + 1); }
    h.key = key; h.t = now;
  }, []);
  const edit = (kind: LayerKind, p: LayerPatch, key = `${kind}:${Object.keys(p).join(",")}`) => { snap(key); onChange(kind, p); };
  /** Undo / redo keep the uploaded logo itself (its upload isn't part of history); only its placement and look revert. */
  const restore = (d: PosterDesign) => { const cur = live.current.design.logo; live.current.onReplace({ ...d, logo: { ...d.logo, path: cur.path, aspect: cur.aspect, enabled: d.logo.enabled && !!cur.path } }); };
  const undo = useCallback(() => { const h = hist.current, prev = h.undo.pop(); if (!prev) return; h.redo.push(live.current.design); h.key = ""; restore(prev); tick((n) => n + 1); }, []);
  const redo = useCallback(() => { const h = hist.current, next = h.redo.pop(); if (!next) return; h.undo.push(live.current.design); h.key = ""; restore(next); tick((n) => n + 1); }, []);

  useEffect(() => { if (open) { hist.current = { undo: [], redo: [], key: "", t: 0 }; setEditing(null); setZoom(100); tick((n) => n + 1); } }, [open]);
  useEffect(() => {
    if (document.getElementById("cp-fonts")) return;
    const l = document.createElement("link"); l.id = "cp-fonts"; l.rel = "stylesheet"; l.href = "https://fonts.googleapis.com/css2?family=Noto+Sans:wght@700&display=swap"; document.head.appendChild(l);
  }, []);

  /** A layer's size as a % of the poster (measured from the DOM so it is exact for any font, zoom or text). */
  const boxPct = (kind: LayerKind) => {
    const pr = poster.current?.getBoundingClientRect(), er = els.current[kind]?.getBoundingClientRect();
    return pr && er && pr.width ? { w: (er.width / pr.width) * 100, h: (er.height / pr.height) * 100 } : { w: 10, h: 5 };
  };
  const align = (how: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") => {
    const b = boxPct(sel), p: LayerPatch = {};
    if (how === "left") p.x = r1(MARGIN + b.w / 2); else if (how === "hcenter") p.x = 50; else if (how === "right") p.x = r1(100 - MARGIN - b.w / 2);
    else if (how === "top") p.y = r1(MARGIN + b.h / 2); else if (how === "vcenter") p.y = 50; else p.y = r1(100 - MARGIN - b.h / 2);
    edit(sel, p, `${sel}:align`);
  };

  // Window keys: Esc, undo / redo, arrow nudging (ignored while typing in a field).
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      const L = live.current, t = e.target as HTMLElement, typing = ["INPUT", "SELECT", "TEXTAREA"].includes(t.tagName) || t.isContentEditable;
      if (e.key === "Escape") { e.preventDefault(); if (L.editing) setEditing(null); else L.onClose(); return; }
      if ((e.ctrlKey || e.metaKey) && !typing) {
        const k = e.key.toLowerCase();
        if (k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
        if (k === "y") { e.preventDefault(); redo(); return; }
      }
      if (typing || L.editing || !e.key.startsWith("Arrow")) return;
      e.preventDefault();
      const step = e.shiftKey ? 2 : 0.5, l = L.design[L.sel], d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      const m = d[e.key]; if (!m) return;
      snap(`${L.sel}:nudge`);
      L.onChange(L.sel, { x: clamp(r1(l.x + m[0]), 0, 100), y: clamp(r1(l.y + m[1]), 0, 100) });
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; };
  }, [open, undo, redo, snap]);

  // ── pointer gestures on the canvas ──
  function startMove(e: RPointerEvent<HTMLElement>, kind: LayerKind) {
    if (editing === kind) return;
    onSelect(kind);
    const pr = poster.current?.getBoundingClientRect(), er = els.current[kind]?.getBoundingClientRect(), l = design[kind];
    if (!pr || !er) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    snap(`${kind}:drag:${Date.now()}`);
    gesture.current = { t: "move", kind, dx: e.clientX - (pr.left + (l.x / 100) * pr.width), dy: e.clientY - (pr.top + (l.y / 100) * pr.height), w: er.width, h: er.height };
    setActive(kind);
  }
  function startResize(e: RPointerEvent<HTMLElement>, kind: LayerKind) {
    e.stopPropagation(); e.preventDefault();
    const pr = poster.current?.getBoundingClientRect(), l = design[kind];
    if (!pr) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const cx = pr.left + (l.x / 100) * pr.width, cy = pr.top + (l.y / 100) * pr.height;
    snap(`${kind}:resize:${Date.now()}`);
    gesture.current = { t: "resize", kind, cx, cy, d0: Math.max(8, Math.hypot(e.clientX - cx, e.clientY - cy)), s0: kind === "logo" ? design.logo.width : design[kind].size };
    setActive(kind);
  }
  function onMove(e: RPointerEvent<HTMLElement>) {
    const g = gesture.current, pr = poster.current?.getBoundingClientRect();
    if (!g || !pr || !pr.width) return;
    if (g.t === "resize") {
      const ratio = Math.hypot(e.clientX - g.cx, e.clientY - g.cy) / g.d0;
      if (g.kind === "logo") onChange("logo", { width: clamp(Math.round(g.s0 * ratio), 6, 45) });
      else onChange(g.kind, { size: clamp(Math.round(g.s0 * ratio), 12, 64) });
      return;
    }
    // Move, with magnetic snapping of the centre and the safe-margin edges.
    let x = ((e.clientX - g.dx - pr.left) / pr.width) * 100, y = ((e.clientY - g.dy - pr.top) / pr.height) * 100;
    const tx = (SNAP_PX / pr.width) * 100, ty = (SNAP_PX / pr.height) * 100, hw = (g.w / pr.width) * 50, hh = (g.h / pr.height) * 50;
    const gx: number[] = [], gy: number[] = [];
    const snapAxis = (v: number, half: number, tol: number, out: number[]) => {
      const c: [number, number, number][] = [[50, 50, 50], [MARGIN + half, MARGIN, MARGIN], [100 - MARGIN - half, 100 - MARGIN, 100 - MARGIN]].map(([target, , line]) => [target, Math.abs(v - target), line] as [number, number, number]);
      const best = c.filter((q) => q[1] <= tol).sort((a, b) => a[1] - b[1])[0];
      if (best) { out.push(best[2]); return best[0]; }
      return v;
    };
    x = snapAxis(x, hw, tx, gx); y = snapAxis(y, hh, ty, gy);
    setGuides({ x: gx, y: gy });
    onChange(g.kind, { x: clamp(r1(x), 0, 100), y: clamp(r1(y), 0, 100) });
  }
  function onUp(e: RPointerEvent<HTMLElement>) {
    gesture.current = null; setGuides({ x: [], y: [] }); setActive(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }

  if (!open) return null;
  const cq = (ref: number) => `${((ref / REF_WIDTH) * 100).toFixed(3)}cqw`;
  const l = sel === "logo" ? null : design[sel];
  const lg = design.logo;
  const can = { undo: hist.current.undo.length > 0, redo: hist.current.redo.length > 0 };
  const posterW = `calc(min(calc((90vh - 9.5rem) * ${aspect || 1}), calc(94vw - 15rem)) * ${zoom / 100})`;
  const pillOn = l ? l.pill : false;

  const layerRow = (kind: LayerKind) => {
    const on = kind === "logo" ? lg.enabled && hasLogo : design[kind].enabled;
    return (
      <li key={kind}>
        <div className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 ${sel === kind ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40" : "border-slate-200 dark:border-slate-700"}`}>
          <button type="button" onClick={() => onChange(kind, { enabled: !on })} disabled={kind === "logo" && !hasLogo} aria-label={`${on ? "Hide" : "Show"} ${NAMES[kind]}`} aria-pressed={on} className="rounded p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-200 dark:hover:bg-slate-700">{on ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}</button>
          <button type="button" onClick={() => onSelect(kind)} className="min-h-8 flex-1 text-left text-sm font-semibold text-slate-900 dark:text-white">{NAMES[kind]}</button>
        </div>
        {kind === "logo" && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5 pl-1">
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-[11px] font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800">
              {logo.busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <ImagePlus className="h-3 w-3" />}{hasLogo ? "Replace" : "Upload logo"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={logo.busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) logo.onFile(f); e.target.value = ""; }} />
            </label>
            {hasLogo && <button type="button" onClick={logo.onRemove} className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50 dark:border-red-500/30 dark:text-red-300"><Trash2 className="h-3 w-3" />Remove</button>}
            <span className="text-[10px] text-slate-500 dark:text-slate-400">PNG, JPG, WebP · 2 MB</span>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label="Poster studio" className="flex h-[90vh] w-[94vw] flex-col overflow-hidden rounded-xl bg-slate-100 shadow-2xl dark:bg-slate-950">
        {/* Top bar: undo / redo, the selected layer's formatting, zoom, Done */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-white px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900">
          <button type="button" className={bar} onClick={undo} disabled={!can.undo} title="Undo (Ctrl+Z)" aria-label="Undo"><Undo2 className="h-4 w-4" /></button>
          <button type="button" className={bar} onClick={redo} disabled={!can.redo} title="Redo (Ctrl+Y)" aria-label="Redo"><Redo2 className="h-4 w-4" /></button>
          <span className="mx-1 h-5 w-px bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
          <span className="rounded bg-sky-100 px-2 py-1 text-[11px] font-bold text-sky-900 dark:bg-sky-950 dark:text-sky-100">{NAMES[sel]}</span>
          {l && (
            <>
              <select aria-label="Font family" className={`${sel8} max-w-44`} value={l.font} onChange={(e) => edit(sel, { font: e.target.value as FontKey })}>
                {FONT_GROUPS.map((g) => <optgroup key={g} label={g}>{FONTS.filter((f) => f.group === g).map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}</optgroup>)}
              </select>
              <button type="button" className={`${bar} w-8 justify-center font-extrabold ${snapWeight(l.font, l.weight) >= 700 ? barOn : ""}`} aria-pressed={snapWeight(l.font, l.weight) >= 700} title="Bold" aria-label="Bold" onClick={() => edit(sel, { weight: snapWeight(l.font, l.weight) >= 700 ? 400 : 700 })}>B</button>
              <select aria-label="Font weight" className={sel8} value={l.weight} onChange={(e) => edit(sel, { weight: Number(e.target.value) })} title={snapWeight(l.font, l.weight) !== l.weight ? `This font has no ${l.weight}; ${snapWeight(l.font, l.weight)} is used` : undefined}>
                {WEIGHTS.map((o) => <option key={o.w} value={o.w}>{o.label}</option>)}
              </select>
              <div className="inline-flex items-center gap-0.5" role="group" aria-label="Font size">
                <button type="button" className={bar} aria-label="Smaller" onClick={() => edit(sel, { size: clamp(l.size - 1, 12, 64) }, `${sel}:size`)}><Minus className="h-3.5 w-3.5" /></button>
                <input aria-label="Font size in px" type="number" min={12} max={64} value={l.size} onChange={(e) => edit(sel, { size: clamp(Math.round(Number(e.target.value) || 12), 12, 64) }, `${sel}:size`)} className={`${sel8} w-14 text-center`} />
                <button type="button" className={bar} aria-label="Larger" onClick={() => edit(sel, { size: clamp(l.size + 1, 12, 64) }, `${sel}:size`)}><Plus className="h-3.5 w-3.5" /></button>
              </div>
              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">Text
                <input type="color" aria-label="Text colour" value={l.color} onChange={(e) => edit(sel, { color: e.target.value }, `${sel}:color`)} className="h-8 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-600" /></label>
              <span className="hidden items-center gap-1 xl:inline-flex">{SWATCHES.slice(0, 6).map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => edit(sel, { color: c })} className="h-5 w-5 rounded-full border border-slate-300 dark:border-slate-600" style={{ background: c }} />)}</span>
              <div className="inline-flex" role="group" aria-label="Box style">
                <button type="button" className={`${bar} rounded-r-none ${pillOn ? barOn : ""}`} aria-pressed={pillOn} onClick={() => edit(sel, { pill: true })}>With Box</button>
                <button type="button" className={`${bar} -ml-px rounded-l-none ${!pillOn ? barOn : ""}`} aria-pressed={!pillOn} onClick={() => edit(sel, { pill: false, ...(BOX_EFFECTS.includes(l.effect) ? { effect: "none" as EffectKey } : {}) })}>Plain</button>
              </div>
              {pillOn ? (
                <>
                  <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">Box
                    <input type="color" aria-label="Backdrop colour" value={l.pillColor} onChange={(e) => edit(sel, { pillColor: e.target.value }, `${sel}:pillColor`)} className="h-8 w-9 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-600" /></label>
                  <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">Opacity
                    <input type="range" aria-label="Box opacity" min={10} max={100} step={5} value={l.pillOpacity} onChange={(e) => edit(sel, { pillOpacity: Number(e.target.value) }, `${sel}:pillOpacity`)} className="w-20" /></label>
                </>
              ) : (
                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200"><input type="checkbox" checked={l.shadow} onChange={(e) => edit(sel, { shadow: e.target.checked })} />Shadow</label>
              )}
              <select aria-label="Effect" className={`${sel8} max-w-40`} value={l.effect} onChange={(e) => edit(sel, { effect: e.target.value as EffectKey })}>
                {EFFECTS.map((f) => <option key={f.key} value={f.key} disabled={!l.pill && BOX_EFFECTS.includes(f.key)}>{f.label}{!l.pill && BOX_EFFECTS.includes(f.key) ? " (needs box)" : ""}</option>)}
              </select>
            </>
          )}
          {sel === "logo" && (
            <>
              <div className="inline-flex items-center gap-0.5" role="group" aria-label="Logo width">
                <button type="button" className={bar} aria-label="Narrower" disabled={!hasLogo} onClick={() => edit("logo", { width: clamp(lg.width - 1, 6, 45) }, "logo:width")}><Minus className="h-3.5 w-3.5" /></button>
                <span className={`${sel8} inline-flex w-14 items-center justify-center`}>{lg.width}%</span>
                <button type="button" className={bar} aria-label="Wider" disabled={!hasLogo} onClick={() => edit("logo", { width: clamp(lg.width + 1, 6, 45) }, "logo:width")}><Plus className="h-3.5 w-3.5" /></button>
              </div>
              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200">Opacity
                <input type="range" aria-label="Logo opacity" min={20} max={100} step={5} value={lg.opacity} disabled={!hasLogo} onChange={(e) => edit("logo", { opacity: Number(e.target.value) }, "logo:opacity")} className="w-24" /></label>
              <select aria-label="Backdrop frame" className={sel8} value={lg.frame} disabled={!hasLogo} onChange={(e) => edit("logo", { frame: e.target.value as "none" | "white" | "dark" })}>
                <option value="none">Frame: None</option><option value="white">Frame: White Pill</option><option value="dark">Frame: Dark Pill</option>
              </select>
            </>
          )}
          <span className="mx-1 h-5 w-px bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
          <div className="inline-flex" role="group" aria-label="Align">
            {([["left", AlignStartHorizontal, "Align left"], ["hcenter", AlignCenterHorizontal, "Center horizontally"], ["right", AlignEndHorizontal, "Align right"], ["top", AlignStartVertical, "Align top"], ["vcenter", AlignCenterVertical, "Center vertically"], ["bottom", AlignEndVertical, "Align bottom"]] as const).map(([k, Icon, label], i) => (
              <button key={k} type="button" className={`${bar} ${i > 0 ? "-ml-px rounded-l-none" : ""} ${i < 5 ? "rounded-r-none" : ""}`} onClick={() => align(k)} title={label} aria-label={label}><Icon className="h-4 w-4" /></button>
            ))}
          </div>
          <div className="ml-auto inline-flex items-center gap-1" role="group" aria-label="Zoom">
            <button type="button" className={bar} aria-label="Zoom out" onClick={() => setZoom((z) => clamp(z - 10, 50, 150))}><Minus className="h-3.5 w-3.5" /></button>
            <input type="range" aria-label="Zoom" min={50} max={150} step={10} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-24" />
            <button type="button" className={bar} aria-label="Zoom in" onClick={() => setZoom((z) => clamp(z + 10, 50, 150))}><Plus className="h-3.5 w-3.5" /></button>
            <span className="w-10 text-center text-xs font-semibold text-slate-700 tabular-nums dark:text-slate-200">{zoom}%</span>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg bg-[#0A0B0D] px-4 py-1.5 text-sm font-bold text-white hover:bg-[#17181C] dark:bg-[#D12014] dark:hover:bg-[#E83E32]">Done</button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Left tool rail */}
          <div className="flex shrink-0 flex-col border-b border-slate-200 bg-white lg:w-60 lg:border-r lg:border-b-0 dark:border-slate-700 dark:bg-slate-900">
            <div role="tablist" aria-label="Tools" className="grid grid-cols-3 border-b border-slate-200 dark:border-slate-700">
              {([["layers", Layers, "Layers"], ["text", Type, "Text"], ["align", AlignCenterHorizontal, "Align"]] as const).map(([k, Icon, label]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-bold ${tab === k ? "bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-100" : "text-slate-600 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800"}`}><Icon className="h-4 w-4" aria-hidden="true" />{label}</button>
              ))}
            </div>
            <div className="max-h-40 overflow-y-auto p-2.5 lg:max-h-none lg:flex-1">
              {tab === "layers" && <ul className="space-y-2">{(["to", "footer", "logo"] as const).map(layerRow)}</ul>}
              {tab === "text" && (
                <div className="space-y-3 text-xs">
                  <div><label htmlFor="st-prefix" className="mb-1 block font-semibold text-slate-800 dark:text-slate-100">“To:” label</label>
                    <input id="st-prefix" maxLength={30} value={design.to.text} onChange={(e) => edit("to", { text: e.target.value })} className={`${sel8} w-full`} /></div>
                  <div><label htmlFor="st-sample" className="mb-1 block font-semibold text-slate-800 dark:text-slate-100">Preview sample name</label>
                    {sampleFromList ? <p id="st-sample" className={`${sel8} flex w-full items-center`}>{sample}</p> : <input id="st-sample" maxLength={40} value={sampleRaw} placeholder="Your Guest Name" onChange={(e) => onSampleChange(e.target.value)} className={`${sel8} w-full`} />}
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">Preview only. Each recipient&apos;s own name is printed.</p></div>
                  <div><label htmlFor="st-footer" className="mb-1 block font-semibold text-slate-800 dark:text-slate-100">Footer text</label>
                    <input id="st-footer" maxLength={120} value={design.footer.text} onChange={(e) => edit("footer", { text: e.target.value, enabled: true })} placeholder="Company · phone · website" className={`${sel8} w-full`} />
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">{"{name}"} and {"{place}"} are replaced. Double-click a text layer on the poster to edit it in place.</p></div>
                  <label className="flex items-center gap-2 text-slate-800 dark:text-slate-100"><input type="checkbox" checked={design.to.showPlace} onChange={(e) => edit("to", { showPlace: e.target.checked })} />Add “, Place” after the name</label>
                </div>
              )}
              {tab === "align" && (
                <div className="space-y-2 text-xs">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">Place {NAMES[sel]}</p>
                  <div className="grid grid-cols-2 gap-1.5">{PRESETS.map((p) => <button key={p.label} type="button" className={bar} onClick={() => edit(sel, { x: p.x, y: p.y }, `${sel}:preset`)}>{p.label}</button>)}</div>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">Drag on the poster, use the arrow keys (0.5%, Shift 2%) or the align buttons above. Magenta lines show the centre and the 5% safe margins.</p>
                </div>
              )}
            </div>
          </div>

          {/* Canvas */}
          <div className="relative min-h-0 flex-1 overflow-auto p-3">
            <div className="m-auto" style={{ width: posterW }}>
              <div ref={poster} className="relative overflow-visible rounded-sm shadow-xl select-none [container-type:inline-size]" style={{ background: "#ffffff" }} onPointerDown={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === "IMG") setEditing(null); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="Poster" draggable={false} className="block h-auto w-full" />
                {guides.x.map((x) => <span key={`gx${x}`} aria-hidden="true" className="pointer-events-none absolute top-0 bottom-0 z-20 w-px" style={{ left: `${x}%`, background: GUIDE }} />)}
                {guides.y.map((y) => <span key={`gy${y}`} aria-hidden="true" className="pointer-events-none absolute right-0 left-0 z-20 h-px" style={{ top: `${y}%`, background: GUIDE }} />)}
                {(["logo", "to", "footer"] as const).map((kind) => {
                  const isLogo = kind === "logo", layer = design[kind];
                  if (!layer.enabled || (isLogo && !hasLogo)) return null;
                  const selected = sel === kind, dragging = active === kind, isEditing = editing === kind;
                  let inner: React.ReactNode;
                  if (isLogo) {
                    const css = logoCss(lg, cq);
                    inner = <span className="inline-flex" style={css.box as CSSProperties}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={logo.url} alt="" draggable={false} className="block max-w-none" style={css.img as CSSProperties} /></span>;
                  } else {
                    const tl = design[kind as "to" | "footer"], text = layerText(kind as "to" | "footer", tl, sample, samplePlace), empty = !text;
                    const font = FONTS.find((f) => f.key === tl.font) ?? FONTS[0];
                    const style: CSSProperties = { ...(layerCss(tl, cq) as CSSProperties), fontFamily: font.css, ...(empty ? { opacity: 0.6, outline: "1px dashed #fff" } : {}) };
                    const suffix = kind === "to" ? `${sample}${tl.showPlace && samplePlace ? `, ${samplePlace}` : ""}` : "";
                    inner = isEditing ? (
                      <span className="inline-flex items-baseline" style={style}>
                        <input autoFocus aria-label={kind === "to" ? "Edit the label" : "Edit the footer text"} value={tl.text} size={Math.max(2, tl.text.length + 1)} maxLength={kind === "to" ? 30 : 120}
                          onChange={(e) => edit(kind, { text: e.target.value }, `${kind}:inline`)} onBlur={() => setEditing(null)} onKeyDown={(e) => { if (e.key === "Enter") setEditing(null); e.stopPropagation(); }} onPointerDown={(e) => e.stopPropagation()}
                          style={{ font: "inherit", color: "inherit", background: "transparent", border: 0, outline: "1px dashed rgba(255,255,255,.8)", padding: 0, margin: 0, minWidth: "2ch", width: `${Math.max(2, tl.text.length + 1)}ch` }} />
                        {suffix}
                      </span>
                    ) : <span className="inline-block whitespace-nowrap" style={style}>{empty ? (kind === "footer" ? "Double-click to type your footer" : `${tl.text}Name`) : text}</span>;
                  }
                  return (
                    <span
                      key={kind} ref={(el) => { els.current[kind] = el; }} tabIndex={0} role="button" aria-label={`${NAMES[kind]} layer`} aria-pressed={selected}
                      onPointerDown={(e) => startMove(e, kind)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onFocus={() => onSelect(kind)}
                      onDoubleClick={() => { if (!isLogo) { onSelect(kind); setEditing(kind); } }}
                      className={`absolute touch-none whitespace-nowrap ${isEditing ? "cursor-text" : dragging ? "cursor-grabbing" : "cursor-grab"} ${selected ? "" : "hover:outline-1 hover:outline-dashed hover:outline-white"}`}
                      style={{ left: `${layer.x}%`, top: `${layer.y}%`, transform: "translate(-50%, -50%)", zIndex: selected ? 10 : 5, outline: selected ? "2px solid #7c3aed" : undefined, outlineOffset: 3 }}
                    >
                      {inner}
                      {selected && !isEditing && HANDLES.map(([h, pos]) => (
                        <span key={h} aria-hidden="true" onPointerDown={(e) => startResize(e, kind)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
                          className={`absolute z-30 h-3 w-3 touch-none rounded-full border-2 border-[#7c3aed] bg-white shadow ${pos}`} style={{ margin: -3 }} />
                      ))}
                    </span>
                  );
                })}
              </div>
            </div>
            <p className="pointer-events-none absolute bottom-1 left-3 rounded bg-black/55 px-2 py-0.5 text-[10px] text-white">Drag to move · corners resize · double-click text to edit · arrows nudge · Ctrl+Z / Ctrl+Y · Esc closes</p>
          </div>
        </div>
      </div>
    </div>
  );
}
