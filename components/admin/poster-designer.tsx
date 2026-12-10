"use client";

import { ImagePlus, Loader2, Maximize2, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { BOX_EFFECTS, EFFECTS, FONTS, FONTS_HREF, snapWeight, WEIGHTS, layerCss, layerText, LAYER_PRESETS, logoCss, LOGO_MAX_BYTES, REF_WIDTH, SWATCHES, type EffectKey, type FontKey, type LayerPatch, type PosterDesign, type PosterLayer } from "@/lib/campaign";

export type LayerKind = "to" | "footer" | "logo";
/** The footer logo's preview URL (a local object URL) and its upload actions. */
export interface LogoControl { url: string; busy: boolean; onFile: (f: File) => void; onRemove: () => void }
export const FONT_GROUPS = [...new Set(FONTS.map((f) => f.group))];
const LABEL: Record<LayerKind, string> = { to: "To: {Name}", footer: "Footer", logo: "Footer Logo" };
const lbl = "mb-1 block text-sm font-semibold text-slate-800 dark:text-slate-100";
const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n * 10) / 10));

/** Live preview effects. The same looks are baked into the server PNG by layerCss (static); only the motion is preview-only. */
const KEYFRAMES = `
@keyframes cpGlow{0%,100%{filter:drop-shadow(0 0 .1em currentColor)}50%{filter:drop-shadow(0 0 .45em currentColor)}}
@keyframes cpPop{0%,100%{transform:scale(1)}40%{transform:scale(1.09)}60%{transform:scale(.97)}80%{transform:scale(1.03)}}
@keyframes cpShimmer{0%{background-position:120% 0}100%{background-position:-20% 0}}
@keyframes cpSlide{0%{clip-path:inset(0 100% 0 0)}35%,85%{clip-path:inset(0 0 0 0)}100%{clip-path:inset(0 0 0 0)}}
.cpfx-glow{animation:cpGlow 2.2s ease-in-out infinite}
.cpfx-pop{animation:cpPop 2.4s ease-in-out infinite;transform-origin:center}
.cpfx-shimmer{background-size:220% 100% !important;animation:cpShimmer 2.6s linear infinite}
.cpfx-highlight{animation:cpSlide 3s ease-out infinite}
@media (prefers-reduced-motion:reduce){.cpfx-glow,.cpfx-pop,.cpfx-shimmer,.cpfx-highlight{animation:none}}`;

/** The poster with both text layers on it. Each layer can be dragged (mouse, pen or touch) or nudged with the arrow keys; picking one selects its controls. */
export function PosterStage({ src, design, sel, onSelect, onChange, sample, samplePlace = "", onExpand, logoSrc = "" }: { src: string; design: PosterDesign; sel: LayerKind; onSelect: (k: LayerKind) => void; onChange: (k: LayerKind, p: LayerPatch) => void; sample: string; samplePlace?: string; /** Shows a small expand button on the poster (opens the large editor). */ onExpand?: () => void; /** Preview URL of the uploaded footer logo. */ logoSrc?: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const grab = useRef<{ kind: LayerKind; dx: number; dy: number } | null>(null); // pointer offset from the layer centre, so it doesn't jump when picked up
  const [dragging, setDragging] = useState<LayerKind | null>(null);
  useEffect(() => {
    if (document.getElementById("cp-fonts")) return;
    const l = document.createElement("link"); l.id = "cp-fonts"; l.rel = "stylesheet"; l.href = FONTS_HREF; document.head.appendChild(l);
  }, []);

  function start(e: PointerEvent<HTMLElement>, kind: LayerKind) {
    const r = stage.current?.getBoundingClientRect(), l = design[kind];
    onSelect(kind);
    if (!r || !r.width || !r.height) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { kind, dx: e.clientX - (r.left + (l.x / 100) * r.width), dy: e.clientY - (r.top + (l.y / 100) * r.height) };
    setDragging(kind);
  }
  function move(e: PointerEvent<HTMLElement>, kind: LayerKind) {
    const r = stage.current?.getBoundingClientRect(), g = grab.current;
    if (!g || g.kind !== kind || !r || !r.width || !r.height) return;
    onChange(kind, { x: clamp(((e.clientX - g.dx - r.left) / r.width) * 100), y: clamp(((e.clientY - g.dy - r.top) / r.height) * 100) });
  }
  function end(e: PointerEvent<HTMLElement>) {
    grab.current = null; setDragging(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }
  function key(e: KeyboardEvent<HTMLElement>, kind: LayerKind) {
    const l = design[kind], step = e.shiftKey ? 5 : 1, d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = d[e.key]; if (!m) return;
    e.preventDefault(); onChange(kind, { x: clamp(l.x + m[0]), y: clamp(l.y + m[1]) });
  }
  const cq = (ref: number) => `${((ref / REF_WIDTH) * 100).toFixed(3)}cqw`;
  const active = design[sel];

  return (
    <div ref={stage} className="relative touch-pan-y overflow-hidden rounded-lg select-none [container-type:inline-size]">
      <style>{KEYFRAMES}</style>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="Poster preview" draggable={false} className="block h-auto w-full" />
      {design.logo.enabled && logoSrc && (() => {
        const lg = design.logo, css = logoCss(lg, cq), selected = sel === "logo", isDrag = dragging === "logo";
        return (
          <span
            key="logo" role="slider" tabIndex={0} aria-label="Footer Logo position: drag, or use the arrow keys" aria-valuetext={`X ${lg.x}%, Y ${lg.y}%`} aria-valuenow={lg.x} aria-valuemin={0} aria-valuemax={100}
            onPointerDown={(e) => start(e, "logo")} onPointerMove={(e) => move(e, "logo")} onPointerUp={end} onPointerCancel={end} onKeyDown={(e) => key(e, "logo")} onFocus={() => onSelect("logo")}
            className={`absolute touch-none outline-2 outline-offset-4 outline-white hover:outline-dashed focus-visible:outline-dashed ${isDrag ? "cursor-grabbing outline-dashed" : "cursor-grab"} ${selected ? "outline-solid ring-2 ring-sky-400/80" : ""}`}
            style={{ left: `${lg.x}%`, top: `${lg.y}%`, transform: "translate(-50%, -50%)", zIndex: selected ? 2 : 1 }}
          >
            <span className="inline-flex" style={css.box as CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logoSrc} alt="" draggable={false} className="block max-w-none" style={css.img as CSSProperties} />
            </span>
          </span>
        );
      })()}
      {(["to", "footer"] as const).map((kind) => {
        const l = design[kind];
        if (!l.enabled) return null;
        const text = layerText(kind, l, sample, samplePlace), empty = !text;
        const font = FONTS.find((f) => f.key === l.font) ?? FONTS[0];
        const selected = sel === kind, isDrag = dragging === kind;
        const outer: CSSProperties = { left: `${l.x}%`, top: `${l.y}%`, transform: "translate(-50%, -50%)", zIndex: selected ? 2 : 1 };
        return (
          <span
            key={kind} role="slider" tabIndex={0} aria-label={`${LABEL[kind]} position: drag, or use the arrow keys`} aria-valuetext={`X ${l.x}%, Y ${l.y}%`} aria-valuenow={l.x} aria-valuemin={0} aria-valuemax={100}
            onPointerDown={(e) => start(e, kind)} onPointerMove={(e) => move(e, kind)} onPointerUp={end} onPointerCancel={end} onKeyDown={(e) => key(e, kind)} onFocus={() => onSelect(kind)}
            className={`absolute touch-none whitespace-nowrap outline-2 outline-offset-4 outline-white hover:outline-dashed focus-visible:outline-dashed ${isDrag ? "cursor-grabbing outline-dashed" : "cursor-grab"} ${selected ? "outline-solid ring-2 ring-sky-400/80" : ""}`}
            style={outer}
          >
            <span className={`inline-block ${empty ? "" : `cpfx-${!l.pill && BOX_EFFECTS.includes(l.effect) ? "none" : l.effect}`}`} style={{ ...(layerCss(l, cq) as CSSProperties), fontFamily: font.css, ...(empty ? { opacity: 0.55, outline: "1px dashed #fff" } : {}) }}>{empty ? (kind === "footer" ? "Type your footer text" : `${l.text}Name`) : text}</span>
          </span>
        );
      })}
      {onExpand && <button type="button" onClick={onExpand} aria-label="Enlarge and edit the poster" title="Enlarge & Edit" className="absolute right-1.5 bottom-1.5 z-10 rounded-md bg-black/65 p-1.5 text-white hover:bg-black/85"><Maximize2 className="h-4 w-4" aria-hidden="true" /></button>}
      <span aria-hidden="true" className={`pointer-events-none absolute top-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums transition-opacity ${dragging ? "opacity-100" : "opacity-70"}`}>{LABEL[sel]} · X {active.x}% · Y {active.y}%</span>
    </div>
  );
}

/** Controls for the To: {Name} and Footer text layers. */
function TextFields({ design, sel, onChange, sample, sampleRaw, sampleFromList, onSampleChange, idPrefix }: { design: PosterDesign; sel: "to" | "footer"; onChange: (k: LayerKind, p: LayerPatch) => void; sample: string; sampleRaw: string; sampleFromList: boolean; onSampleChange: (v: string) => void; idPrefix: string }) {
  const l = design[sel], set = (p: Partial<PosterLayer>) => onChange(sel, p), id = (n: string) => `${idPrefix}-${sel}-${n}`;
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {sel === "to" ? (
        <>
          <div>
            <label htmlFor={id("text")} className={lbl}>Label before the name</label>
            <Input id={id("text")} maxLength={30} value={l.text} onChange={(e) => set({ text: e.target.value })} placeholder="To: " />
          </div>
          <div>
            <label htmlFor={`${idPrefix}-sample`} className={lbl}>Preview sample name</label>
            {sampleFromList ? <p id={`${idPrefix}-sample`} className="flex min-h-11 items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">{sample}</p>
              : <Input id={`${idPrefix}-sample`} maxLength={40} value={sampleRaw} onChange={(e) => onSampleChange(e.target.value)} placeholder="Your Guest Name" />}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800 sm:col-span-2 dark:text-slate-100"><input type="checkbox" checked={l.showPlace} onChange={(e) => set({ showPlace: e.target.checked })} className="h-4 w-4" />Add the recipient&apos;s place after the name when the table has one (“To: Name, Place”)</label>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 sm:col-span-2">The poster prints <b>label + recipient&apos;s name</b>, e.g. “{l.text}{sample}”. The name is added automatically for each recipient, so type only the label (like “To: ”). {sampleFromList ? "The preview uses the first named recipient in your table, or the one you pick with the eye icon." : "The sample name is only for this preview; add a recipient with a name in the table and the preview uses theirs."}</p>
        </>
      ) : (
        <div className="sm:col-span-2">
          <label htmlFor={id("text")} className={lbl}>Footer text (company, phone, website, tagline; {"{name}"} and {"{place}"} allowed)</label>
          <Input id={id("text")} maxLength={120} value={l.text} onChange={(e) => set({ text: e.target.value })} placeholder="Intelli AD · +91 98765 43210 · intelli-ad.vercel.app" />
        </div>
      )}
      <div className="sm:col-span-2"><span className={lbl}>Position</span>
        <div className="flex flex-wrap gap-2">{LAYER_PRESETS[sel].map((p) => <Button key={p.label} size="sm" variant={l.x === p.x && l.y === p.y ? "primary" : "secondary"} onClick={() => set({ x: p.x, y: p.y })}>{p.label}</Button>)}</div></div>
      <div><label htmlFor={id("x")} className={lbl}>Horizontal (X {l.x}%)</label><input id={id("x")} type="range" min={0} max={100} step={0.5} value={l.x} onChange={(e) => set({ x: Number(e.target.value) })} className="w-full" /></div>
      <div><label htmlFor={id("y")} className={lbl}>Vertical (Y {l.y}%)</label><input id={id("y")} type="range" min={0} max={100} step={0.5} value={l.y} onChange={(e) => set({ y: Number(e.target.value) })} className="w-full" /></div>
      <div className="sm:col-span-2"><label htmlFor={id("size")} className={lbl}>Font size ({l.size}px on a 1080px-wide poster)</label><input id={id("size")} type="range" min={12} max={64} step={1} value={l.size} onChange={(e) => set({ size: Number(e.target.value) })} className="w-full" /></div>
      <div>
        <span className={lbl}>Text colour</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {SWATCHES.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={l.color.toLowerCase() === c.toLowerCase()} onClick={() => set({ color: c })} className={`h-7 w-7 rounded-full border-2 ${l.color.toLowerCase() === c.toLowerCase() ? "border-sky-500" : "border-slate-300 dark:border-slate-600"}`} style={{ background: c }} />)}
          <input type="color" aria-label="Custom text colour" value={l.color} onChange={(e) => set({ color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-600" />
        </div>
      </div>
      <div>
        <label htmlFor={id("font")} className={lbl}>Font</label>
        <Select id={id("font")} value={l.font} onChange={(e) => set({ font: e.target.value as FontKey })}>
          {FONT_GROUPS.map((g) => <optgroup key={g} label={g}>{FONTS.filter((f) => f.group === g).map((f) => <option key={f.key} value={f.key}>{f.label} ({f.family})</option>)}</optgroup>)}
        </Select>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Malayalam, Hindi, Tamil, Kannada and Telugu text uses Noto Sans automatically.</p>
      </div>
      <div className="sm:col-span-2">
        <span className={lbl}>Font weight</span>
        <div role="group" aria-label="Font weight" className="grid grid-cols-5 gap-1.5">
          {WEIGHTS.map((o) => <Button key={o.w} size="sm" variant={l.weight === o.w ? "primary" : "secondary"} aria-pressed={l.weight === o.w} className="px-1 text-xs" onClick={() => set({ weight: o.w })}>{o.label} {o.w}</Button>)}
        </div>
        {snapWeight(l.font, l.weight) !== l.weight && <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">This font has no {l.weight} weight, so {snapWeight(l.font, l.weight)} is used.</p>}
      </div>
      <div className="sm:col-span-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
        <span className={lbl}>Text style</span>
        <div role="group" aria-label="Text style" className="grid grid-cols-2 gap-2">
          <Button variant={l.pill ? "primary" : "secondary"} aria-pressed={l.pill} onClick={() => set({ pill: true })}>With Box (Pill)</Button>
          <Button variant={!l.pill ? "primary" : "secondary"} aria-pressed={!l.pill} onClick={() => set({ pill: false, ...(BOX_EFFECTS.includes(l.effect) ? { effect: "none" as EffectKey } : {}) })}>Without Box (Plain Text)</Button>
        </div>
        {l.pill ? (
          <div className="mt-2 grid items-center gap-3 sm:grid-cols-[auto_1fr]">
            <div className="flex items-center gap-2"><span className="text-xs font-semibold text-slate-700 dark:text-slate-200">Box colour</span><input type="color" aria-label="Box colour" value={l.pillColor} onChange={(e) => set({ pillColor: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-slate-300 bg-white p-0.5 dark:border-slate-600" /></div>
            <div><label htmlFor={id("op")} className="text-xs font-semibold text-slate-700 dark:text-slate-200">Box opacity {l.pillOpacity}%</label><input id={id("op")} type="range" min={10} max={100} step={5} value={l.pillOpacity} onChange={(e) => set({ pillOpacity: Number(e.target.value) })} className="w-full" /></div>
          </div>
        ) : (
          <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-slate-800 dark:text-slate-100"><input type="checkbox" checked={l.shadow} onChange={(e) => set({ shadow: e.target.checked })} className="h-4 w-4" />Subtle drop shadow (helps readability on bright posters)</label>
        )}
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={id("fx")} className={lbl}>Effect</label>
        <Select id={id("fx")} value={l.effect} onChange={(e) => set({ effect: e.target.value as EffectKey })}>{EFFECTS.map((f) => <option key={f.key} value={f.key} disabled={!l.pill && BOX_EFFECTS.includes(f.key)}>{f.label}{!l.pill && BOX_EFFECTS.includes(f.key) ? " (needs a box)" : ""}</option>)}</Select>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">The preview animates; the WhatsApp poster is a still image with the same look baked in (glow, sticker outline, gradient pill or marker bar). Shimmer and Slide-In Highlight need a box, so they are only available With Box.</p>
      </div>
    </div>
  );
}

const FRAMES = [{ k: "none", label: "None (Transparent)" }, { k: "white", label: "White Pill" }, { k: "dark", label: "Dark Pill" }] as const;

/** Controls for the footer logo (always a circle): upload / replace / remove, size, opacity, frame and position. */
function LogoFields({ design, onChange, logo, idPrefix }: { design: PosterDesign; onChange: (k: LayerKind, p: LayerPatch) => void; logo: LogoControl; idPrefix: string }) {
  const l = design.logo, set = (p: Partial<typeof l>) => onChange("logo", p), id = (n: string) => `${idPrefix}-logo-${n}`;
  const has = !!l.path && !!logo.url;
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <span className={lbl}>Logo image</span>
        <div className="flex flex-wrap items-center gap-2">
          {has && /* eslint-disable-next-line @next/next/no-img-element */ <img src={logo.url} alt="Uploaded logo" className="h-12 w-12 rounded border border-slate-200 bg-[repeating-conic-gradient(#e2e8f0_0%_25%,#fff_0%_50%)] bg-[length:12px_12px] object-contain dark:border-slate-700" />}
          <label className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800">
            {logo.busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />}{has ? "Replace logo" : "Upload logo"}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={logo.busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) logo.onFile(f); e.target.value = ""; }} />
          </label>
          {has && <button type="button" onClick={logo.onRemove} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/10"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />Remove</button>}
        </div>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">PNG, JPG or WebP up to {LOGO_MAX_BYTES / 1048576} MB. The logo is always shown as a circle (a square logo works best; wide ones lose their sides). It turns on automatically once uploaded.</p>
      </div>
      {has && (
        <>
          <div className="sm:col-span-2"><span className={lbl}>Position</span>
            <div className="flex flex-wrap gap-2">{LAYER_PRESETS.logo.map((p) => <Button key={p.label} size="sm" variant={l.x === p.x && l.y === p.y ? "primary" : "secondary"} onClick={() => set({ x: p.x, y: p.y })}>{p.label}</Button>)}</div></div>
          <div><label htmlFor={id("x")} className={lbl}>Horizontal (X {l.x}%)</label><input id={id("x")} type="range" min={0} max={100} step={0.5} value={l.x} onChange={(e) => set({ x: Number(e.target.value) })} className="w-full" /></div>
          <div><label htmlFor={id("y")} className={lbl}>Vertical (Y {l.y}%)</label><input id={id("y")} type="range" min={0} max={100} step={0.5} value={l.y} onChange={(e) => set({ y: Number(e.target.value) })} className="w-full" /></div>
          <div><label htmlFor={id("w")} className={lbl}>Logo width ({l.width}% of the poster)</label><input id={id("w")} type="range" min={6} max={45} step={1} value={l.width} onChange={(e) => set({ width: Number(e.target.value) })} className="w-full" /></div>
          <div><label htmlFor={id("op")} className={lbl}>Opacity ({l.opacity}%)</label><input id={id("op")} type="range" min={20} max={100} step={5} value={l.opacity} onChange={(e) => set({ opacity: Number(e.target.value) })} className="w-full" /></div>
          <div className="sm:col-span-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/60">
            <span className={lbl}>Frame behind the logo</span>
            <div role="group" aria-label="Logo frame" className="grid grid-cols-3 gap-2">{FRAMES.map((f) => <Button key={f.k} size="sm" variant={l.frame === f.k ? "primary" : "secondary"} aria-pressed={l.frame === f.k} onClick={() => set({ frame: f.k })}>{f.label}</Button>)}</div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">A white pill helps dark logos on dark posters; a dark pill helps white logos on bright ones.</p>
          </div>
        </>
      )}
    </div>
  );
}

/** Tabs for the three layers and the full set of controls for the selected one. */
export function LayerControls({ design, sel, onSelect, onChange, sample, sampleRaw, sampleFromList, onSampleChange, logo, idPrefix = "pl" }: { design: PosterDesign; sel: LayerKind; onSelect: (k: LayerKind) => void; onChange: (k: LayerKind, p: LayerPatch) => void; sample: string; sampleRaw: string; /** true when the sample is the first named recipient's real name */ sampleFromList: boolean; onSampleChange: (v: string) => void; logo: LogoControl; /** Distinguishes the ids when two copies are on screen (the page and the enlarged editor). */ idPrefix?: string }) {
  const hasLogo = !!design.logo.path && !!logo.url;
  return (
    <div className="mt-4 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
      <div role="tablist" aria-label="Poster layers" className="grid gap-2 sm:grid-cols-3">
        {(["to", "footer", "logo"] as const).map((k) => (
          <div key={k} className={`flex items-center gap-2 rounded-lg border px-3 py-2 ${sel === k ? "border-sky-500 bg-sky-50 dark:bg-sky-950/40" : "border-slate-200 dark:border-slate-700"}`}>
            <input type="checkbox" aria-label={`Show the ${LABEL[k]} layer`} disabled={k === "logo" && !hasLogo} checked={k === "logo" ? design.logo.enabled && hasLogo : design[k].enabled} onChange={(e) => { onChange(k, { enabled: e.target.checked }); if (e.target.checked) onSelect(k); }} className="h-4 w-4" />
            <button type="button" role="tab" aria-selected={sel === k} onClick={() => onSelect(k)} className="min-h-9 flex-1 text-left text-sm font-semibold text-slate-900 dark:text-white">{LABEL[k]}</button>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Drag any layer on the poster preview to place it. Recipients without a name only get the To layer skipped; the Footer and the logo are still printed.</p>
      {sel === "logo" ? <LogoFields design={design} onChange={onChange} logo={logo} idPrefix={idPrefix} /> : <TextFields design={design} sel={sel} onChange={onChange} sample={sample} sampleRaw={sampleRaw} sampleFromList={sampleFromList} onSampleChange={onSampleChange} idPrefix={idPrefix} />}
    </div>
  );
}
