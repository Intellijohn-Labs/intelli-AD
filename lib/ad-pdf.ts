import type { ReceiptData } from "@/lib/receipt";
import { PAYMENT_LABEL } from "@/lib/receipt";
import { formatDate, formatDateTime, formatINR } from "@/lib/utils";

/**
 * Client-side Release Order / Ad Content PDF. The ad text is drawn on a canvas by the browser, which shapes Malayalam properly with the
 * Noto Sans Malayalam web font the site already loads (a PDF library without a text shaper would print boxes or broken conjuncts). Each page is
 * embedded as a JPEG in a small hand-written PDF, so there is no dependency and no server-side rendering. (Text in the PDF isn't selectable.)
 */
export interface AdPdfSection { heading: string; rows?: [string, string][]; text?: string }
export interface AdPdfData { title: string; subtitle?: string; badge?: string; sections: AdPdfSection[]; footer?: string }

const W = 1240, H = 1754, M = 80, PW = 595.28, PH = 841.89; // A4 at 150 dpi, margins, and the page size in PDF points
const FONT = "'Noto Sans Malayalam','Inter',system-ui,-apple-system,'Segoe UI',sans-serif";
const NAVY = "#0A2472", INK = "#111827", MUTE = "#6B7280", RULE = "#D1D5DB";

/** Greedy line wrap that never splits a Malayalam conjunct (breaks only between grapheme clusters when a single word is too wide). */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
	const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
	const out: string[] = [];
	for (const para of text.replace(/\r/g, "").split("\n")) {
		if (!para.trim()) { out.push(""); continue; }
		let line = "";
		for (const word of para.split(/(\s+)/)) {
			if (ctx.measureText(line + word).width <= maxW) { line += word; continue; }
			if (line.trim()) { out.push(line.trimEnd()); line = ""; }
			if (ctx.measureText(word).width <= maxW) { line = word.trimStart(); continue; }
			for (const g of seg ? Array.from(seg.segment(word), (s) => s.segment) : Array.from(word)) {
				if (ctx.measureText(line + g).width > maxW && line) { out.push(line); line = ""; }
				line += g;
			}
		}
		out.push(line.trimEnd());
	}
	return out;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
	return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}

async function ensureFonts() {
	try {
		await Promise.all([
			document.fonts.load(`600 30px ${FONT}`, "അആഇ ക്ഷ"), document.fonts.load(`400 30px ${FONT}`, "അആഇ ക്ഷ"),
			document.fonts.load("700 30px Inter", "Ag"), document.fonts.load("400 30px Inter", "Ag"),
		]);
		await document.fonts.ready;
	} catch { /* fall back to system fonts */ }
}

export async function buildAdPdf(data: AdPdfData): Promise<Blob> {
	await ensureFonts();
	const logo = await loadImage("/logo.png");
	const pages: HTMLCanvasElement[] = [];
	let cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, y = 0;
	const newPage = () => {
		cv = document.createElement("canvas"); cv.width = W; cv.height = H;
		ctx = cv.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); ctx.textBaseline = "alphabetic";
		pages.push(cv); y = M;
	};
	const need = (h: number) => { if (y + h > H - M - 40) newPage(); };
	newPage();

	// Header: logo, title, optional status stamp.
	if (logo) ctx!.drawImage(logo, M, y, 96, 96);
	ctx!.fillStyle = NAVY; ctx!.font = `700 44px ${FONT}`; ctx!.fillText(data.title, M + (logo ? 120 : 0), y + 44);
	if (data.subtitle) { ctx!.fillStyle = MUTE; ctx!.font = `500 26px ${FONT}`; ctx!.fillText(data.subtitle, M + (logo ? 120 : 0), y + 86); }
	if (data.badge) {
		ctx!.font = `700 26px ${FONT}`; const bw = ctx!.measureText(data.badge).width + 40;
		ctx!.strokeStyle = "#B45309"; ctx!.lineWidth = 3; ctx!.strokeRect(W - M - bw, y + 8, bw, 52);
		ctx!.fillStyle = "#B45309"; ctx!.fillText(data.badge, W - M - bw + 20, y + 44);
	}
	y += 120; ctx!.fillStyle = NAVY; ctx!.fillRect(M, y, W - 2 * M, 4); y += 40;

	for (const s of data.sections) {
		need(110);
		ctx!.fillStyle = NAVY; ctx!.font = `700 30px ${FONT}`; ctx!.fillText(s.heading.toUpperCase(), M, y + 28); y += 48;
		ctx!.fillStyle = RULE; ctx!.fillRect(M, y - 10, W - 2 * M, 2);
		for (const [k, v] of s.rows ?? []) {
			ctx!.font = `500 27px ${FONT}`;
			const lines = wrap(ctx!, v || "—", W - 2 * M - 360);
			need(lines.length * 40 + 12);
			ctx!.fillStyle = MUTE; ctx!.font = `500 25px ${FONT}`; ctx!.fillText(k, M, y + 28);
			ctx!.fillStyle = INK; ctx!.font = `600 27px ${FONT}`;
			for (const l of lines) { ctx!.fillText(l, M + 360, y + 28); y += 40; }
			y += 6;
		}
		if (s.text !== undefined) {
			ctx!.font = `400 30px ${FONT}`;
			const lines = wrap(ctx!, s.text || "—", W - 2 * M - 48);
			for (let i = 0; i < lines.length;) {
				need(48 * 2 + 40);
				const room = Math.max(1, Math.floor((H - M - 40 - y - 40) / 48)), chunk = lines.slice(i, i + room);
				ctx!.fillStyle = "#F5FAFF"; ctx!.fillRect(M, y, W - 2 * M, chunk.length * 48 + 32);
				ctx!.strokeStyle = "#BAE6FD"; ctx!.lineWidth = 2; ctx!.strokeRect(M, y, W - 2 * M, chunk.length * 48 + 32);
				ctx!.fillStyle = INK; ctx!.font = `400 30px ${FONT}`;
				chunk.forEach((l, j) => ctx!.fillText(l, M + 24, y + 48 + j * 48 - 8));
				y += chunk.length * 48 + 32; i += chunk.length;
			}
			y += 8;
		}
		y += 28;
	}
	pages.forEach((p, i) => {
		const c = p.getContext("2d")!; c.fillStyle = MUTE; c.font = `400 22px ${FONT}`;
		c.fillText(data.footer ?? "Generated by AI admanager", M, H - 50);
		const n = `Page ${i + 1} of ${pages.length}`; c.fillText(n, W - M - c.measureText(n).width, H - 50);
	});
	return assemble(pages.map((p) => ({ jpeg: dataUrlBytes(p.toDataURL("image/jpeg", 0.92)), w: p.width, h: p.height })));
}

function dataUrlBytes(url: string): Uint8Array {
	const b = atob(url.split(",")[1]), u = new Uint8Array(b.length);
	for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
	return u;
}

/** Minimal PDF 1.4: one full-page JPEG per page. */
function assemble(pages: { jpeg: Uint8Array; w: number; h: number }[]): Blob {
	const enc = new TextEncoder(), chunks: Uint8Array[] = [], offsets: number[] = [];
	let len = 0;
	const push = (d: Uint8Array | string) => { const u = typeof d === "string" ? enc.encode(d) : d; chunks.push(u); len += u.length; };
	const obj = (n: number, body: () => void) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push("\nendobj\n"); };
	push("%PDF-1.4\n");
	obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
	obj(2, () => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + 3 * i} 0 R`).join(" ")}] /Count ${pages.length} >>`));
	pages.forEach((p, i) => {
		obj(3 + 3 * i, () => { push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`); push(p.jpeg); push("\nendstream"); });
		const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
		obj(4 + 3 * i, () => push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
		obj(5 + 3 * i, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${3 + 3 * i} 0 R >> >> /Contents ${4 + 3 * i} 0 R >>`));
	});
	const count = 3 + 3 * pages.length, xref = len;
	push(`xref\n0 ${count}\n0000000000 65535 f \n`);
	for (let n = 1; n < count; n++) push(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
	push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
	return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

/** Release Order content for a /book booking. `payment` carries what the receipt doesn't know (UTR, verification state). */
export function receiptPdfData(r: ReceiptData, payment: { utr?: string; status: string }): AdPdfData {
	const t = r.quote.totals, offer = r.agencyOffer, net = offer?.net ?? t.total;
	const paid = r.paid ?? r.paymentMethod === "wallet";
	return {
		title: "Release Order", subtitle: `${r.bookingId}  ·  ${r.roNumber}`, badge: paid ? "PAID" : r.manualProof ? "VERIFICATION PENDING" : "PAYMENT PENDING",
		sections: [
			{ heading: "Booking", rows: [
				["Booking ID", r.bookingId], ["RO number", r.roNumber], ["Publication / edition", r.quote.lines.map((l) => `${l.newspaperName} · ${l.editionName}`).join(", ")],
				["Category", `${r.adTypeLabel} · ${r.categoryName}`], ["Release date(s)", (r.insertionDates?.length ? r.insertionDates : [r.releaseDate]).map((d) => formatDate(d)).join(", ")],
				["Booked on", formatDateTime(r.paidAt)], ...(r.displaySpec ? [["Size", r.displaySpec] as [string, string]] : []), ...(r.enhancements.length ? [["Enhancements", r.enhancements.join(", ")] as [string, string]] : []),
			] },
			{ heading: "Customer / Partner", rows: [
				["Name", r.contact.fullName], ...(r.contact.company ? [["Company", r.contact.company] as [string, string]] : []), ["Mobile", r.contact.phone], ["Email", r.contact.email],
				...(r.contact.gstin ? [["GSTIN", r.contact.gstin.toUpperCase()] as [string, string]] : []), ["Address", r.contact.address],
			] },
			{ heading: "Ad / news content", text: r.adText ?? `${r.displaySpec ?? ""}${r.artworkName ? ` · Artwork: ${r.artworkName}` : ""}`.trim() },
			{ heading: "Payment", rows: [
				...(offer ? [["Subtotal (incl. GST)", formatINR(offer.gross, { decimals: true })] as [string, string], [`Agency offer (−${offer.percent}%)`, `−${formatINR(offer.discount, { decimals: true })}`] as [string, string]] : []),
				["Net payable", formatINR(net, { decimals: true })], ["Payment method", PAYMENT_LABEL[r.paymentMethod]], ...(payment.utr ? [["UTR / transaction ID", payment.utr] as [string, string]] : r.paymentMethod === "wallet" ? [["Transaction ID", r.transactionId] as [string, string]] : []),
				["Payment status", payment.status],
			] },
		],
	};
}
