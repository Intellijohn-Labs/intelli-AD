/** WhatsApp campaign helpers shared by the admin page and the dispatch route (safe for the browser). */
import { normalizePhone } from "./wedding";

export const CAMPAIGN_MEDIA: Record<string, { kind: "image" | "video"; ext: string }> = {
  "image/png": { kind: "image", ext: "png" }, "image/jpeg": { kind: "image", ext: "jpg" }, "image/webp": { kind: "image", ext: "webp" }, "video/mp4": { kind: "video", ext: "mp4" },
};
export const CAMPAIGN_ACCEPT = "image/png,image/jpeg,image/webp,video/mp4";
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
export function personalize(caption: string, name: string): string {
  return caption.replace(/\{name\}/gi, name.trim() || "there");
}

/** Caption plus the optional link, as it will be sent. */
export function composeCaption(caption: string, link: string, name: string): string {
  const body = personalize(caption.trim(), name);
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
