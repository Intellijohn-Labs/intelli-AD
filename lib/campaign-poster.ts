import { ImageResponse } from "next/og";
import sharp from "sharp";
import { createElement as h, type ReactElement } from "react";
import { FONTS, snapWeight, layerCss, layerText, logoCss, REF_WIDTH, type PosterDesign, type PosterLayer } from "./campaign";

/** Meta's media header limit is 5 MB; aim for well under 800 KB so it downloads fast and never times out. */
const JPEG_TARGET = 800 * 1024;
const JPEG_MAX_SIDE = 1600;

/** Flattens onto white and encodes a lightweight JPEG (quality 88, longest side at most 1600 px), lowering the quality only if it is still over the size target. */
export async function toLightJpeg(img: Buffer): Promise<Buffer> {
  const base = sharp(img).rotate().flatten({ background: "#ffffff" }).resize({ width: JPEG_MAX_SIDE, height: JPEG_MAX_SIDE, fit: "inside", withoutEnlargement: true });
  let out = await base.clone().jpeg({ quality: 88, mozjpeg: true }).toBuffer();
  for (const q of [80, 72, 64]) { if (out.length <= JPEG_TARGET) break; out = await base.clone().jpeg({ quality: q, mozjpeg: true }).toBuffer(); }
  return out;
}

/** Output width cap: keeps the PNG small enough for WhatsApp (5 MB image limit). */
const MAX_W = 1080;

const SCRIPTS: { re: RegExp; family: string }[] = [
  { re: /[ഀ-ൿ]/, family: "Noto Sans Malayalam" }, { re: /[ऀ-ॿ]/, family: "Noto Sans Devanagari" }, { re: /[஀-௿]/, family: "Noto Sans Tamil" },
  { re: /[ಀ-೿]/, family: "Noto Sans Kannada" }, { re: /[ఀ-౿]/, family: "Noto Sans Telugu" },
];

type FontData = { name: string; data: ArrayBuffer; weight: 300 | 400 | 500 | 700 | 800; style: "normal" };

/** A TTF for the given Google font family, subset to the characters needed (Google serves TTF to clients it doesn't recognise). */
async function loadFont(family: string, weight: number, text: string): Promise<FontData | null> {
  try {
    const fam = encodeURIComponent(family).replace(/%20/g, "+");
    // Single-weight families (Anton, Pacifico) reject a wght axis, so ask for the weight only when it isn't the default 400.
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${fam}${weight === 400 ? "" : `:wght@${weight}`}&text=${encodeURIComponent(text)}`, { signal: AbortSignal.timeout(8000) })).text();
    const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!url) return null;
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return r.ok ? { name: family, data: await r.arrayBuffer(), weight: weight as FontData["weight"], style: "normal" } : null;
  } catch { return null; }
}

/**
 * Renders the poster with the "To: {name}", Footer and logo layers printed on it, then encodes a lightweight JPEG (the render is at most 1080 px wide) using next/og (Satori).
 * Position, size, colour, font, backdrop and effect come from the same `layerCss` the browser preview uses, so the two match.
 * The poster is passed in as bytes (embedded as a data URI). Indian-script text gets the matching Noto Sans font at render time.
 */
export async function renderPersonalizedPoster(p: { poster: Buffer; mime: string; width: number; height: number; name: string; place?: string; design: PosterDesign; /** The uploaded footer logo's bytes (needed when design.logo is enabled). */ logo?: { data: Buffer; mime: string } }): Promise<Buffer> {
  const w = Math.min(MAX_W, Math.max(200, Math.round(p.width))), hgt = Math.max(200, Math.round(w * (p.height / p.width)));
  const u = (ref: number) => `${Math.max(0.5, Math.round(((ref * w) / REF_WIDTH) * 10) / 10)}px`;

  const layers = ([["to", p.design.to], ["footer", p.design.footer]] as const)
    .map(([kind, l]) => ({ l: l as PosterLayer, text: layerText(kind, l, p.name, p.place ?? "") }))
    .filter((x) => x.text);

  // Fonts: each layer's chosen family plus the Indic fallback its text needs.
  const need = new Map<string, { family: string; weight: number; text: string }>();
  const add = (family: string, weight: number, text: string) => { const k = `${family}:${weight}`; const e = need.get(k); need.set(k, { family, weight, text: (e?.text ?? "") + text }); };
  for (const { l, text } of layers) {
    const f = FONTS.find((x) => x.key === l.font) ?? FONTS[0];
    const sw = snapWeight(l.font, l.weight);
    add(f.family, sw, text);
    add("Noto Sans", sw, text); // Latin fallback for glyphs a decorative font lacks (digits, punctuation)
    const sc = SCRIPTS.find((s) => s.re.test(text));
    if (sc) add(sc.family, sw, text);
  }
  const fonts = (await Promise.all([...need.values()].map((n) => loadFont(n.family, n.weight, [...new Set(n.text)].join(""))))).filter((f): f is FontData => !!f);
  const have = new Set(fonts.map((f) => f.name));

  const nodes: ReactElement[] = layers.map(({ l, text }, i) => {
    const f = FONTS.find((x) => x.key === l.font) ?? FONTS[0];
    const sc = SCRIPTS.find((s) => s.re.test(text));
    const stack = [f.family, sc?.family, "Noto Sans"].filter((n): n is string => !!n && have.has(n));
    return h("div", {
      key: i,
      style: { ...layerCss(l, u), display: "flex", position: "absolute", left: Math.round((l.x / 100) * w), top: Math.round((l.y / 100) * hgt), transform: "translate(-50%, -50%)", fontFamily: [...new Set(stack), "sans-serif"].join(", ") },
    }, text);
  });

  if (p.design.logo.enabled && p.logo) {
    const lg = p.design.logo, css = logoCss(lg, u);
    // No translate() here: Satori clips an overflow-hidden box at its un-translated position, so the centre is turned into left / top by hand.
    const pad = parseFloat(String(css.box.padding)), iw = parseFloat(String(css.img.width)), ih = parseFloat(String(css.img.height));
    const left = Math.round((lg.x / 100) * w - (iw + 2 * pad) / 2), top = Math.round((lg.y / 100) * hgt - (ih + 2 * pad) / 2);
    nodes.unshift(h("div", { key: "logo", style: { ...css.box, position: "absolute", left, top } },
      // eslint-disable-next-line @next/next/no-img-element
      h("img", { src: `data:${p.logo.mime};base64,${p.logo.data.toString("base64")}`, width: iw, height: ih, style: css.img })));
  }

  const tree = h("div", { style: { display: "flex", position: "relative", width: w, height: hgt } },
    // eslint-disable-next-line @next/next/no-img-element
    h("img", { src: `data:${p.mime};base64,${p.poster.toString("base64")}`, width: w, height: hgt, style: { position: "absolute", left: 0, top: 0, width: w, height: hgt, objectFit: "cover" } }),
    h("div", { style: { position: "absolute", left: 0, top: 0, width: w, height: hgt, display: "flex" } }, ...nodes));
  const res = new ImageResponse(tree, { width: w, height: hgt, fonts: fonts.length ? fonts : undefined });
  return toLightJpeg(Buffer.from(await res.arrayBuffer()));
}
