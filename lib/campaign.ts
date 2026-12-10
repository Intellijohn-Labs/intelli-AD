/** WhatsApp campaign helpers shared by the admin page and the dispatch route (safe for the browser). */
import { normalizePhone } from "./wedding";

export const CAMPAIGN_MEDIA: Record<string, { kind: "image" | "video"; ext: string }> = {
  "image/png": { kind: "image", ext: "png" }, "image/jpeg": { kind: "image", ext: "jpg" }, "image/webp": { kind: "image", ext: "webp" }, "video/mp4": { kind: "video", ext: "mp4" },
};
/** Campaigns send an approved image-header template, so only images are accepted. */
export const CAMPAIGN_ACCEPT = "image/png,image/jpeg,image/webp";
export const CAMPAIGN_IMAGE_PATH = /^campaigns\/(personalized\/)?[0-9a-f-]{36}\.(png|jpg|webp)$/;
export const SAMPLE_CAMPAIGN_CSV = "Name,Place,WhatsApp Number\nSuresh Kumar,Thrissur,+91 98470 12345\nMary Joseph,Kottayam,9946012345\nAbdul Rahman,Kozhikode,+91 94470 55555\n";
export const DEFAULT_CAMPAIGN_TEMPLATE = "adtest";
export const MAX_CAMPAIGN_BYTES = 16 * 1024 * 1024;
export const CAMPAIGN_PATH = /^campaigns\/[0-9a-f-]{36}\.(png|jpg|webp|mp4)$/;
export const MAX_RECIPIENTS = 1000;

export interface Recipient { name: string; phone: string }

/** A valid Indian mobile as 91XXXXXXXXXX, or "" when it isn't one. */
export function indianMobile(raw: string): string {
  const d = normalizePhone(raw);
  return /^91[6-9]\d{9}$/.test(d) ? d : "";
}

/** Replaces {name}; a missing name falls back to "there" so the greeting still reads naturally. */
export function personalize(caption: string, name: string, place = ""): string {
  return caption.replace(/\{name\}/gi, name.trim() || "there").replace(/\{place\}/gi, place.trim());
}

/** Caption plus the optional link, as it will be sent. */
export function composeCaption(caption: string, link: string, name: string, place = ""): string {
  const body = personalize(caption.trim(), name, place);
  const l = link.trim();
  return l ? `${body}${body ? "\n\n" : ""}${l}` : body;
}

/**
 * Parses pasted text or CSV rows: "Name, Phone", "Phone, Name", "Name<tab>Phone" or just a phone per line.
 * Quoted CSV cells are handled; a header row is skipped because it contains no valid number.
 */
export function parseRecipients(text: string): { valid: Recipient[]; invalid: string[] } {
  const valid: Recipient[] = [], invalid: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim();
    if (!t) continue;
    const cells = (t.match(/("([^"]|"")*"|[^,;\t|]+)/g) ?? []).map((c) => c.trim().replace(/^"|"$/g, "").replace(/""/g, '"').trim()).filter(Boolean);
    let phone = "", name = "";
    for (const c of cells) {
      const p = indianMobile(c);
      if (p && !phone && c.replace(/[\d\s+()\-.]/g, "") === "") phone = p;
      else if (!name) name = c;
    }
    if (!phone) {
      // "Name 98765 43210" with no separator: take the trailing digits as the number.
      const m = t.match(/^(.*?)[\s:-]*(\+?[\d][\d\s\-()]{8,})$/);
      const p = m ? indianMobile(m[2]) : "";
      if (p) { phone = p; name = m![1].replace(/[,;|"]/g, "").trim(); }
    }
    if (phone) valid.push({ name: name.slice(0, 80), phone });
    else if (!/^(name|phone|mobile|number)\b/i.test(t)) invalid.push(t.slice(0, 60));
  }
  return { valid, invalid };
}

/** Drops repeats (by phone), keeping the first occurrence. */
export function dedupe(list: Recipient[]): Recipient[] {
  const seen = new Set<string>();
  return list.filter((r) => (seen.has(r.phone) ? false : (seen.add(r.phone), true)));
}

export const csvCell = (v: string) => `"${v.replace(/"/g, '""')}"`;

/** Text for the template's body variable {{1}}: {name} filled in; Meta rejects newlines, tabs and runs of 5+ spaces inside a variable. */
export function bodyVariable(caption: string, name: string, place = ""): string {
  return personalize(caption, name, place).replace(/[\r\n\t]+/g, " ").replace(/ {5,}/g, "    ").trim().slice(0, 1024);
}

// ── Poster designer: two independent text layers ("To: {Name}" and a footer) shared by the live preview and the server render ──

export type FontKey = "sans" | "serif" | "display" | "script" | "mono";
export type EffectKey = "none" | "glow" | "pop" | "shimmer" | "highlight";
/** Font sizes are given in px on a 1080 px wide poster and scale with the poster's width. */
export const REF_WIDTH = 1080;
export const FONTS: { key: FontKey; label: string; /** Google Fonts family and weight (also used by the server render). */ family: string; weight: number; css: string }[] = [
  { key: "sans", label: "Clean Sans", family: "Noto Sans", weight: 700, css: "'Noto Sans', 'Noto Sans Malayalam', 'Noto Sans Devanagari', 'Noto Sans Tamil', sans-serif" },
  { key: "serif", label: "Classic Serif", family: "Noto Serif", weight: 700, css: "'Noto Serif', 'Noto Sans Malayalam', 'Noto Sans Devanagari', 'Noto Sans Tamil', serif" },
  { key: "display", label: "Bold Display", family: "Anton", weight: 400, css: "'Anton', 'Noto Sans Malayalam', 'Noto Sans Devanagari', 'Noto Sans Tamil', sans-serif" },
  { key: "script", label: "Script / Cursive", family: "Pacifico", weight: 400, css: "'Pacifico', 'Noto Sans Malayalam', 'Noto Sans Devanagari', 'Noto Sans Tamil', cursive" },
  { key: "mono", label: "Monospace", family: "Roboto Mono", weight: 700, css: "'Roboto Mono', 'Noto Sans Malayalam', monospace" },
];
export const EFFECTS: { key: EffectKey; label: string }[] = [
  { key: "none", label: "None" }, { key: "glow", label: "Soft Glow" }, { key: "pop", label: "Bounce Pop" }, { key: "shimmer", label: "Shimmer / Gradient Pill" }, { key: "highlight", label: "Slide-In Highlight" },
];
/** Effects that need a box behind the text. */
export const BOX_EFFECTS: EffectKey[] = ["shimmer", "highlight"];
export const SWATCHES = ["#FFFFFF", "#000000", "#FFD54A", "#FF5A4F", "#34D399", "#38BDF8", "#F472B6", "#A78BFA"];

export interface PosterLayer {
  enabled: boolean;
  /** "To: " prefix for the name layer; the footer's own text (may contain {name}) for the footer layer. */
  text: string;
  /** Centre of the layer as a % of the poster. */
  x: number; y: number;
  /** px on a 1080 px wide poster, 12 to 64. */
  size: number;
  color: string; font: FontKey; effect: EffectKey;
  /** true = text on a rounded box ("With Box"); false = plain text straight on the poster ("Without Box"). */
  /** To layer only: print "Name, Place" when the recipient has a place. */
  showPlace: boolean;
  pill: boolean; /** Plain text only: a subtle drop shadow for readability. */ shadow: boolean; pillColor: string; /** 10 to 100 */ pillOpacity: number;
}
export interface PosterDesign { to: PosterLayer; footer: PosterLayer }
export const DEFAULT_DESIGN: PosterDesign = {
  to: { enabled: true, text: "To: ", x: 50, y: 8, size: 44, color: "#FFFFFF", font: "sans", effect: "none", showPlace: true, pill: true, shadow: true, pillColor: "#000000", pillOpacity: 55 },
  footer: { enabled: false, text: "", x: 50, y: 94, size: 28, color: "#FFFFFF", font: "sans", effect: "none", showPlace: true, pill: true, shadow: true, pillColor: "#000000", pillOpacity: 55 },
};
export const LAYER_PRESETS = {
  to: [{ label: "Top-Left", x: 22, y: 7 }, { label: "Top-Center", x: 50, y: 7 }, { label: "Bottom-Left", x: 22, y: 93 }, { label: "Bottom-Center", x: 50, y: 93 }],
  footer: [{ label: "Bottom-Center", x: 50, y: 94 }, { label: "Bottom-Left", x: 22, y: 94 }, { label: "Top-Center", x: 50, y: 6 }, { label: "Top-Left", x: 22, y: 6 }],
} as const;

/** The text a layer prints for one recipient: "To: Anil", or the footer text with {name} filled in. Empty when there is nothing to print. */
export function layerText(kind: "to" | "footer", l: PosterLayer, name: string, place = ""): string {
  if (!l.enabled) return "";
  if (kind === "to") return name.trim() ? `${l.text}${name.trim()}${l.showPlace && place.trim() ? `, ${place.trim()}` : ""}`.slice(0, 100) : "";
  return personalize(l.text, name, place).replace(/\s+/g, " ").trim().slice(0, 120);
}
/** Does this recipient need a personalised render at all? */
export const needsRender = (d: PosterDesign, name: string, place = "") => !!(layerText("to", d.to, name, place) || layerText("footer", d.footer, name, place));

const hexRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgba = (h: string, a: number) => { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; };
const mix = (h: string, t: number) => { const [r, g, b] = hexRgb(h); const m = (v: number) => Math.round(v + (255 - v) * t); return `rgb(${m(r)},${m(g)},${m(b)})`; };

/**
 * The visual style of one layer, shared 1:1 by the browser preview (React style, lengths in cqw) and the server render (Satori, lengths in px).
 * `u` converts a size given in reference px (1080 px wide poster) to a length in the caller's unit. No position or animation in here.
 */
export function layerCss(l: PosterLayer, u: (refPx: number) => string) {
  const font = FONTS.find((f) => f.key === l.font) ?? FONTS[0];
  // Shimmer and Slide-In Highlight are box effects: without a box they fall back to plain text.
  const effect: EffectKey = !l.pill && (l.effect === "shimmer" || l.effect === "highlight") ? "none" : l.effect;
  const pillBg = rgba(l.pillColor, l.pillOpacity / 100);
  const css: Record<string, string | number> = { fontSize: u(l.size), fontWeight: font.weight, color: l.color, lineHeight: 1.25, whiteSpace: "nowrap" };
  const pad = (v: number, h: number) => `${u(l.size * v)} ${u(l.size * h)}`;
  const backdrop = () => ({ background: pillBg, padding: pad(0.25, 0.6), borderRadius: u(l.size * 0.7) });
  const shadow = `0 ${u(2)} ${u(6)} rgba(0,0,0,0.75)`;
  switch (effect) {
    // Satori mangles the text when an element has BOTH a text-shadow and a box-shadow, so a backdrop uses the box-shadow only and bare text the text-shadow only.
    case "glow":
      if (l.pill) Object.assign(css, backdrop(), { boxShadow: `0 0 ${u(l.size * 0.5)} ${rgba(l.color, 0.6)}, 0 0 ${u(l.size * 0.2)} ${rgba(l.color, 0.5)}` });
      else css.textShadow = `0 0 ${u(l.size * 0.25)} ${l.color}`;
      break;
    case "pop": // sticker look: hard offset shadow and a light outline
      if (l.pill) Object.assign(css, backdrop(), { border: `${u(Math.max(2, l.size * 0.06))} solid ${l.color}`, boxShadow: `${u(l.size * 0.1)} ${u(l.size * 0.1)} 0 rgba(0,0,0,0.45)` });
      else css.textShadow = `${u(l.size * 0.07)} ${u(l.size * 0.07)} 0 rgba(0,0,0,0.55)`;
      break;
    case "shimmer": // always a gradient pill: the colour sweeps through a light band
      Object.assign(css, { ...backdrop(), background: `linear-gradient(100deg, ${rgba(l.pillColor, Math.max(0.6, l.pillOpacity / 100))} 0%, ${mix(l.pillColor, 0.45)} 45%, ${rgba(l.pillColor, Math.max(0.6, l.pillOpacity / 100))} 100%)`, textShadow: shadow });
      break;
    case "highlight": // marker bar with an accent edge
      Object.assign(css, { ...backdrop(), borderRadius: u(l.size * 0.2), borderLeft: `${u(l.size * 0.22)} solid ${l.color}`, textShadow: shadow });
      break;
    default:
      if (l.pill) Object.assign(css, backdrop());
      else if (l.shadow) css.textShadow = shadow;
  }
  return css;
}
