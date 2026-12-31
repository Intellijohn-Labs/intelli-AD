import { displayWidth, isDisplayOnlyCategory } from "./display";
import { applySpacing } from "./paragraphs";
import { getAdType, getCategory } from "@/data/categories";
import { getNewspaper } from "@/data/newspapers";
import type { BookingState } from "./booking-store";
import { cutoffFor, cutoffRuleFor } from "./cutoff";
import { ENHANCEMENT_LABEL, GST_RATE, type Quote } from "./pricing";
import { formatDate, formatDateTime, formatINR } from "./utils";
import { COMPANY } from "./company";
import { tintOf } from "./tint-colors";

export type PaymentMethod = "upi" | "card" | "netbanking" | "wallet";
export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  upi: "UPI",
  card: "Credit / Debit card",
  netbanking: "Bank transfer / Net banking",
  wallet: "Wallet",
};

export interface ReceiptData {
  bookingId: string;
  roNumber: string;
  transactionId: string;
  paidAt: string;
  paymentMethod: PaymentMethod;
  /** True only when the money was actually taken (today: wallet payments). Anything else is a booking awaiting payment. */
  paid: boolean;
  /** UPI / bank-transfer proof (UTR + screenshot) was submitted and is waiting for admin verification. */
  manualProof?: boolean;
  /** The admin has sent this (confirmed) booking to the newspaper: the timeline moves to "Scheduled for print". */
  dispatched?: boolean;
  contact: { fullName: string; email: string; phone: string; company?: string; gstin?: string; address: string };
  adTypeLabel: string;
  categoryName: string;
  releaseDate: string;
  /** All publication dates (a single date for one-off ads). */
  insertionDates: string[];
  cutoffs: { paper: string; cutoff: string }[];
  adText: string | null;
  displaySpec: string | null;
  artworkName: string | null;
  enhancements: string[];
  documents: string[];
  quote: Quote;
  /** Set when an approved agency's offer % was applied (computed by the server): the bill is Total − discount. */
  agencyOffer?: { percent: number; discount: number; net: number; gross: number };
}

const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");

export function createReceipt(
  s: BookingState,
  quote: Quote,
  contact: ReceiptData["contact"],
  paymentMethod: PaymentMethod,
  bookingId?: string,
  agencyOffer?: ReceiptData["agencyOffer"],
  paid = paymentMethod === "wallet",
): ReceiptData {
  const paperIds = Object.keys(s.selection).filter((k) => s.selection[k].length);
  const isText = s.adType === "classified-text";
  const enh = isText
    ? (Object.keys(ENHANCEMENT_LABEL) as (keyof typeof ENHANCEMENT_LABEL)[]).filter((k) => s.enhancements[k]).map((k) => {
        const amt = quote.enhancementItems.find((i) => i.key === k)?.amount;
        const tint = k === "tint" ? ` · ${tintOf(s.enhancements.tintColor).label} ${tintOf(s.enhancements.tintColor).hex}` : "";
        return `${ENHANCEMENT_LABEL[k]}${tint} (${amt ? formatINR(amt, { decimals: true }) : "Free"})`;
      })
    : s.display.colorMode === "color"
      ? ["Colour printing"]
      : [];
  const now = new Date();
  const wCm = displayWidth(s.display, getNewspaper(paperIds[0])?.rates.colWidthCm ?? 4);
  return {
    agencyOffer,
    bookingId: bookingId ?? `BS-${String(now.getFullYear()).slice(2)}${digits(6)}`,
    roNumber: `RO/${now.getFullYear()}/${digits(6)}`,
    transactionId: `TXN${digits(12)}`,
    paidAt: now.toISOString(),
    paymentMethod,
    paid,
    contact,
    adTypeLabel: getAdType(s.adType).label,
    categoryName: getCategory(s.categoryId)?.name ?? "General",
    releaseDate: s.releaseDate!,
    insertionDates: s.insertionDates?.length ? s.insertionDates : [s.releaseDate!],
    cutoffs: paperIds.map((id) => {
      const paper = getNewspaper(id)!;
      return { paper: paper.name, cutoff: cutoffFor(s.releaseDate!, cutoffRuleFor(paper, s.adType)).toISOString() };
    }),
    adText: isText ? applySpacing(s.text, s.paragraphSpacing).trim() : isDisplayOnlyCategory(s.categoryId) && s.creativeMode === "builder" ? s.text.trim() : !s.artwork && s.text.trim() ? s.text.trim() : null,
    displaySpec: isText ? null : `${wCm} × ${s.display.heightCm} cm = ${(wCm * s.display.heightCm).toFixed(1)} cm², ${s.display.colorMode === "color" ? "colour" : "black & white"}`,
    artworkName: isText ? null : (s.artwork?.name ?? null),
    enhancements: enh,
    // Optional documents (e.g. Ownership on Property ads) can be left empty: skip blank / nameless entries.
    documents: Object.values(s.documents ?? {}).filter((d): d is NonNullable<typeof d> => !!d && typeof d.name === "string" && d.name.trim() !== "").map((d) => d.name),
    quote,
  };
}

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Standalone, printable Release Order document. */
export function receiptToHtml(r: ReceiptData): string {
  const t = r.quote.totals, isPaid = r.paid ?? r.paymentMethod === "wallet";
  // Absolute URL so the logo still loads when the receipt opens as a blob / new window.
  const logoUrl = typeof location !== "undefined" ? `${location.origin}/logo.png` : "/logo.png";
  const rows = r.quote.lines
    .map(
      (l) =>
        `<tr><td>${esc(l.newspaperName)} – ${esc(l.editionName)}</td><td class="n">${formatINR(l.base + l.extra + l.enhancements, { decimals: true })}</td><td class="n">${l.discount ? "−" + formatINR(l.discount, { decimals: true }) : "–"}</td><td class="n">${formatINR(l.net, { decimals: true })}</td></tr>`,
    )
    .join("");
  const row = (label: string, v: number, strong = false) =>
    `<tr class="${strong ? "total" : ""}"><td colspan="3">${label}</td><td class="n">${formatINR(v, { decimals: true })}</td></tr>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Release Order ${esc(r.roNumber)}</title>
<style>
body{font-family:Georgia,serif;color:#1b1b1f;max-width:780px;margin:32px auto;padding:0 24px}
h1{margin:0;font-size:28px;letter-spacing:.04em}.sub{color:#555;font-family:Arial,sans-serif;font-size:12px;text-transform:uppercase;letter-spacing:.12em}
header{border-bottom:3px double #142241;padding-bottom:12px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:flex-end}
table{width:100%;border-collapse:collapse;font-family:Arial,sans-serif;font-size:13px;margin:12px 0}
th,td{padding:6px 8px;border-bottom:1px solid #ddd;text-align:left}.n{text-align:right}.total td{font-weight:bold;border-top:2px solid #142241;font-size:15px}
.ad{font-family:"Courier New",monospace;border:1px solid #999;padding:12px;background:#f7f4ec;white-space:pre-wrap}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 24px;font-family:Arial,sans-serif;font-size:13px}.meta b{display:block;color:#666;font-size:11px;text-transform:uppercase;letter-spacing:.08em}
.seller{font-family:Arial,sans-serif;font-size:12px;color:#333;line-height:1.5;margin:-4px 0 14px}
.stamp{border:2px solid #1b7a3e;color:#1b7a3e;padding:4px 10px;font-family:Arial,sans-serif;font-weight:bold;transform:rotate(-4deg);display:inline-block}
</style></head><body>
<header><div><h1><img src="${esc(logoUrl)}" alt="AI admanager" width="64" height="64" style="vertical-align:middle;border-radius:10px"></h1><div class="sub">Release Order · Newspaper advertising</div></div><div class="stamp"${isPaid ? "" : ' style="border-color:#b45309;color:#b45309"'}>${isPaid ? "PAID" : "PAYMENT PENDING"}</div></header>
<div class="seller"><b>${esc(COMPANY.tradeName)}</b> · ${esc(COMPANY.constitution)} (Proprietor: ${esc(COMPANY.legalName)})<br>GSTIN: ${esc(COMPANY.gstin)}<br>${esc(COMPANY.addressLines.join(" "))}</div>
<div class="meta">
<div><b>RO number</b>${esc(r.roNumber)}</div><div><b>Booking ID</b>${esc(r.bookingId)}</div>
<div><b>Advertiser</b>${esc(r.contact.fullName)}${r.contact.company ? ", " + esc(r.contact.company) : ""}</div><div><b>Release date${(r.insertionDates?.length ?? 1) > 1 ? "s" : ""}</b>${esc((r.insertionDates?.length ? r.insertionDates : [r.releaseDate]).map((d) => formatDate(d)).join(", "))}</div>
<div><b>Ad type</b>${esc(r.adTypeLabel)}</div><div><b>Category</b>${esc(r.categoryName)}</div>
<div><b>Payment</b>${esc(PAYMENT_LABEL[r.paymentMethod])} · ${esc(r.transactionId)}</div><div><b>${isPaid ? "Paid on" : "Booked on"}</b>${esc(formatDateTime(r.paidAt))}</div>
${r.contact.gstin ? `<div><b>GSTIN</b>${esc(r.contact.gstin.toUpperCase())}</div>` : ""}<div><b>Billing address</b>${esc(r.contact.address)}</div>
</div>
<h3>Advertisement</h3>
${r.adText ? `<div class="ad">${esc(r.adText)}</div>` : `<p>${esc(r.displaySpec ?? "")}${r.artworkName ? " · Artwork: " + esc(r.artworkName) : ""}</p>`}
${r.enhancements.length ? `<p>Enhancements: ${r.enhancements.map(esc).join(", ")}</p>` : ""}
<h3>Insertions &amp; charges</h3>
<table><thead><tr><th>Publication / edition</th><th class="n">Charge</th><th class="n">Discount</th><th class="n">Net</th></tr></thead><tbody>${rows}
${t.multiDay > 0 ? `<tr><td colspan="3">Multi-day savings (${t.multiDayPct}% for ${t.insertions} insertions)</td><td class="n">−${formatINR(t.multiDay, { decimals: true })}</td></tr>` : ""}${row("Subtotal after discounts", t.taxable)}${row(`GST (${Math.round(GST_RATE * 100)}%)`, t.gst)}${r.agencyOffer ? `${row("Subtotal (incl. GST)", r.agencyOffer.gross)}<tr><td colspan="3">Agency offer (−${r.agencyOffer.percent}%)</td><td class="n">−${formatINR(r.agencyOffer.discount, { decimals: true })}</td></tr>${row("Net payable", r.agencyOffer.net, true)}` : row(isPaid ? "Total paid" : "Total payable", t.total, true)}</tbody></table>
<p style="font-family:Arial;font-size:11px;color:#666">${isPaid ? "This is a computer-generated Release Order for a demo booking." : "Payment is still pending: this booking is not confirmed until it is paid (pay from your wallet to confirm it)."} Booking cut-offs: ${r.cutoffs.map((c) => esc(c.paper) + " – " + esc(formatDateTime(c.cutoff))).join("; ")}.</p>
</body></html>`;
}
