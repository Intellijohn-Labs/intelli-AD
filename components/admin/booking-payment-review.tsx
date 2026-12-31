"use client";

import { Check, ChevronDown, ClipboardCopy, FileText, Loader2, Mail, MessageCircle, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { buildAdPdf, type AdPdfData } from "@/lib/ad-pdf";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { uploadAdPdfBlob } from "@/lib/ad-pdf-submit";
import { formatINR } from "@/lib/utils";
import type { Dispatch } from "@/lib/dispatch";
import { syncProofCount } from "@/lib/pending-proofs-event";
import { MP_LABEL, type ManualPayment } from "@/lib/manual-payment";

export interface ReviewBooking {
	adPdfUrl?: string | null; /** The price-free copy for the newspaper (made by the admin). */ newspaperPdfUrl?: string | null; ref: string; adText: string | null; artworkUrl: string | null; publication: string; edition: string; adType: string; category: string; customer: string;
	roNumber: string | null; releaseDates: string[]; status: string;
	/** Manual UPI / bank-transfer proof, when there is one (wallet bookings have none). */
	payment?: ManualPayment;
	dispatch?: Dispatch | null;
	/** For regenerating the PDF of older bookings. */
	createdAt: string; contact: { name: string; mobile: string; email: string; address: string }; netPayable: number | null; paymentMethod: string;
}

const tone: Record<ManualPayment["status"], string> = {
	pending_verification: "border-amber-300 bg-amber-50 text-amber-900",
	verified: "border-emerald-300 bg-emerald-50 text-emerald-800",
	rejected: "border-red-300 bg-red-50 text-red-800",
};
const isPdf = (u: string) => /\.pdf(\?|$)/i.test(u);
const fmt = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const btn = "inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 text-sm font-bold disabled:opacity-60";

/** The plain-text ad details sent to the newspaper (email and "Copy Ad Details"). Deliberately no prices, discounts or payment information. */
function adDetails(b: ReviewBooking): string {
	return [
		...(b.roNumber ? [`Release Order: ${b.roNumber}`] : []), `Booking ID: ${b.ref}`, `Publication: ${b.publication}`, `Edition: ${b.edition || "—"}`,
		`Release date(s): ${b.releaseDates.map(fmt).join(", ") || "—"}`, `Category: ${b.adType} / ${b.category}`,
		"", "Ad text:", b.adText ?? "(artwork ad: see the PDF / artwork link below)",
		...(b.adPdfUrl ? ["", "Release Order / Ad PDF (open or download):", b.adPdfUrl] : []), ...(b.artworkUrl ? ["", `Artwork: ${b.artworkUrl}`] : []),
	].join("\n");
}

/** mailto: with the subject and body pre-filled. The ad text is capped so long Malayalam text can't exceed mail clients' URL limits; the PDF link carries everything. */
function mailtoHref(b: ReviewBooking): string {
	const subject = `Release Order ${b.roNumber ? `${b.roNumber} – ` : ""}${b.ref} – ${b.publication}${b.edition ? ` ${b.edition}` : ""}`;
	const text = b.adText && b.adText.length > 700 ? `${b.adText.slice(0, 700)}… (full text in the PDF)` : b.adText;
	const body = adDetails({ ...b, adText: text });
	return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** wa.me link with the same price-free ad details. A bare 10-digit Indian number gets 91 in front; blank opens WhatsApp's contact picker. */
function whatsappHref(b: ReviewBooking, number: string): string {
	const digits = number.replace(/\D/g, ""), to = digits.length === 10 ? `91${digits}` : digits;
	const text = b.adText && b.adText.length > 700 ? `${b.adText.slice(0, 700)}… (full text in the PDF)` : b.adText;
	return `https://wa.me/${to}?text=${encodeURIComponent(adDetails({ ...b, adText: text }))}`;
}

/** Release Order content rebuilt from the stored booking (older bookings never had a PDF made at checkout). */
function pdfDataFor(b: ReviewBooking, withPayment = true): AdPdfData {
	const paid = b.status === "confirmed";
	return {
		title: "Release Order", subtitle: `${b.ref}${b.roNumber ? `  ·  ${b.roNumber}` : ""}`, badge: withPayment ? (paid ? "PAID" : "PAYMENT PENDING") : undefined,
		sections: [
			{ heading: "Booking", rows: [["Booking ID", b.ref], ...(b.roNumber ? [["RO number", b.roNumber] as [string, string]] : []), ["Publication / edition", `${b.publication}${b.edition ? ` · ${b.edition}` : ""}`], ["Category", `${b.adType} · ${b.category}`], ["Release date(s)", b.releaseDates.map(fmt).join(", ") || "—"], ["Booked on", new Date(b.createdAt).toLocaleString("en-IN")]] },
			...(withPayment ? [{ heading: "Customer / Partner", rows: [["Name", b.contact.name], ["Mobile", b.contact.mobile], ["Email", b.contact.email], ["Address", b.contact.address]] as [string, string][] }] : []),
			{ heading: "Ad / news content", text: b.adText ?? (b.artworkUrl ? `Artwork ad: ${b.artworkUrl}` : "") },
			...(!withPayment ? [] : [{ heading: "Payment", rows: [...(b.netPayable != null ? [["Net payable", formatINR(b.netPayable, { decimals: true })] as [string, string]] : []), ["Payment method", b.paymentMethod], ...(b.payment ? [["UTR / transaction ID", b.payment.utr] as [string, string]] : []), ["Payment status", paid ? "Verified" : "Pending"]] as [string, string][] }]),
		],
		...(withPayment ? {} : { footer: "Newspaper copy · AI admanager" }),
	};
}

/**
 * Admin Bookings: opens the review window for a booking. Manual-payment bookings show the proof with Approve / Reject; confirmed bookings show the
 * "Send to Newspaper" tools (Ad PDF, email, copy details, mark as sent).
 */
export function BookingPaymentReview({ b }: { b: ReviewBooking }) {
	const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [note, setNote] = useState("");
	const [ref2, setRef2] = useState(b.dispatch?.reference ?? ""), [dnote, setDnote] = useState(b.dispatch?.note ?? ""), [copied, setCopied] = useState(false);
	const [showProof, setShowProof] = useState(false), [wa, setWa] = useState(""), [pdfBusy, setPdfBusy] = useState(false), [pdfUrl, setPdfUrl] = useState(b.adPdfUrl ?? null);
	const [newsUrl, setNewsUrl] = useState(b.newspaperPdfUrl ?? null), [newsBusy, setNewsBusy] = useState(false), [newsTried, setNewsTried] = useState(false);
	useEffect(() => { try { setWa(localStorage.getItem("intelliad.admin.newspaperWa") ?? ""); } catch { /* storage blocked */ } }, []);
	const router = useRouter(), p = b.payment, bb: ReviewBooking = { ...b, adPdfUrl: newsUrl }, // messages link ONLY the price-free copy
		 confirmed = b.status === "confirmed", final = p?.status === "verified" || confirmed, sent = !!b.dispatch;

	async function call(url: string, body: unknown, fallback: string): Promise<boolean> {
		setBusy(true); setErr("");
		try {
			const r = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
			const j = await r.json().catch(() => ({}));
			if (!r.ok) { setErr(j.error ?? fallback); return false; }
			router.refresh(); void syncProofCount();
			return true;
		} catch { setErr("Network error. Try again."); return false; }
		finally { setBusy(false); }
	}
	async function decide(action: "verify" | "reject") {
		if (action === "reject" && !note.trim()) { setErr("Give a reason when rejecting a payment."); return; }
		if (await call(`/api/admin/bookings/${b.ref}/payment`, { action, note: note.trim() || undefined }, "Couldn't update the payment.")) setOpen(false);
	}
	const dispatch = (action: "send" | "undo") => call(`/api/admin/bookings/${b.ref}/dispatch`, { action, reference: ref2.trim() || undefined, note: dnote.trim() || undefined }, "Couldn't update the booking.").then((ok) => { if (ok && action === "send") setOpen(false); });
	/** Older bookings have no stored PDF: build it here from the booking, download it, and (best effort) store + link it so it's there next time. */
	async function makePdf() {
		setPdfBusy(true); setErr("");
		try {
			const blob = await buildAdPdf(pdfDataFor(b));
			const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Release-Order-${b.ref}.pdf`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
			const path = await uploadAdPdfBlob({ kind: "booking", ref: b.ref }, blob);
			if (path) {
				const l = await fetch("/api/ad-pdf/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingRef: b.ref, path }) });
				if (l.ok) { setPdfUrl(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${TEMPLATE_BUCKET}/${path}`); router.refresh(); }
			}
		} catch { setErr("Couldn't generate the PDF. Try again."); }
		finally { setPdfBusy(false); }
	}
	/** The price-free PDF for the newspaper: booking details and ad content only (no customer details, prices or payment). Built here, stored and linked as customer_details.newspaperPdf. */
	async function makeNewsPdf(download: boolean) {
		setNewsBusy(true); if (download) setErr("");
		try {
			const blob = await buildAdPdf(pdfDataFor(b, false));
			if (download) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `Release-Order-${b.ref}-newspaper.pdf`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
			const path = await uploadAdPdfBlob({ kind: "booking", ref: b.ref }, blob);
			if (path) {
				const l = await fetch("/api/ad-pdf/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingRef: b.ref, path, variant: "newspaper" }) });
				if (l.ok) { setNewsUrl(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${TEMPLATE_BUCKET}/${path}`); router.refresh(); }
			}
		} catch { if (download) setErr("Couldn't generate the newspaper PDF. Try again."); }
		finally { setNewsBusy(false); }
	}
	// Opening a confirmed booking prepares the price-free copy once, so the email / WhatsApp message can link it.
	useEffect(() => { if (open && confirmed && !newsUrl && !newsTried) { setNewsTried(true); void makeNewsPdf(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
	function saveWa(v: string) { setWa(v); try { localStorage.setItem("intelliad.admin.newspaperWa", v); } catch { /* storage blocked */ } }
	async function copy() { try { await navigator.clipboard.writeText(adDetails(bb)); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { setErr("Couldn't copy. Select the ad text and copy it manually."); } }

	// Once the payment is verified, the money details only distract at dispatch time: they stay behind a small toggle.
	const showPay = !confirmed || showProof;
	const chip = confirmed
		? (sent ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-blue-300 bg-blue-50 text-blue-900")
		: tone[p?.status ?? "pending_verification"];
	const chipText = confirmed ? (sent ? "Sent to newspaper ✓" : "Send to newspaper") : `${MP_LABEL[p?.status ?? "pending_verification"]} · Review`;

	return (
		<>
			<button type="button" onClick={() => setOpen(true)} className={`rounded-full border px-2.5 py-1 text-xs font-bold whitespace-nowrap ${chip}`}>{chipText}</button>
			{open && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`Booking ${b.ref}`} onClick={(e) => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
					<div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5 text-slate-900 shadow-xl dark:bg-slate-900 dark:text-white">
						<div className="flex items-start justify-between gap-3">
							<div><h2 className="font-mono text-lg font-extrabold">{b.ref}{b.roNumber ? ` · ${b.roNumber}` : ""}</h2><p className="text-sm text-slate-600 dark:text-slate-300">{b.customer} · {b.publication}{b.edition ? ` · ${b.edition}` : ""} · {b.adType} / {b.category}</p></div>
							<button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
						</div>
						<div className="mt-4 grid gap-4 md:grid-cols-2">
							<div className="space-y-3">
								{p && showPay && <div className="rounded-xl border-2 border-[#FFBA08] bg-[#F5FAFF] p-3 dark:bg-[#0A2472]/30"><p className="text-xs font-bold uppercase text-[#0A2472] dark:text-[#FFBA08]">Net payable</p><p className="text-2xl font-extrabold tabular-nums">₹{p.amount.toLocaleString("en-IN")}</p></div>}
								<dl className="space-y-1 text-sm">
									<div className="flex justify-between gap-3"><dt className="text-slate-500">Publication</dt><dd className="text-right font-semibold">{b.publication}</dd></div>
									<div className="flex justify-between gap-3"><dt className="text-slate-500">Edition</dt><dd className="text-right font-semibold">{b.edition || "—"}</dd></div>
									<div className="flex justify-between gap-3"><dt className="text-slate-500">Category</dt><dd className="text-right font-semibold">{b.adType} / {b.category}</dd></div>
									<div className="flex justify-between gap-3"><dt className="text-slate-500">RO number</dt><dd className="font-mono font-semibold">{b.roNumber ?? "—"}</dd></div>
									{b.releaseDates.length > 0 && <div className="flex justify-between gap-3"><dt className="text-slate-500">Release date(s)</dt><dd className="text-right font-semibold">{b.releaseDates.map(fmt).join(", ")}</dd></div>}
									{p && showPay && <><div className="flex justify-between gap-3"><dt className="text-slate-500">Method</dt><dd className="font-semibold">{p.method}</dd></div>
									<div className="flex justify-between gap-3"><dt className="text-slate-500">UTR / reference</dt><dd className="font-mono font-semibold">{p.utr}</dd></div>
									<div className="flex justify-between gap-3"><dt className="text-slate-500">Submitted</dt><dd>{new Date(p.submittedAt).toLocaleString("en-IN")}</dd></div>
									{p.note && <div><dt className="text-slate-500">Note</dt><dd>{p.note}</dd></div>}</>}
									{b.dispatch && <div className="rounded-lg bg-emerald-50 p-2 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200"><b>Sent to newspaper</b> {new Date(b.dispatch.sentAt).toLocaleString("en-IN")}{b.dispatch.reference ? ` · Ref ${b.dispatch.reference}` : ""}{b.dispatch.note ? ` · ${b.dispatch.note}` : ""}</div>}
								</dl>
								<div><p className="text-xs font-bold uppercase text-slate-500">Ad content</p>
									{b.adText ? <pre className={`mt-1 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm whitespace-pre-wrap dark:border-slate-700 dark:bg-slate-800 ${showPay ? "max-h-40" : "max-h-72"}`}>{b.adText}</pre> : <p className="mt-1 text-sm text-slate-500">No text (artwork ad).</p>}
									{b.artworkUrl && <a href={b.artworkUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-semibold text-blue-700 underline">Open artwork</a>}
								</div>
							</div>
							{p && showPay && <div>
								<p className="text-xs font-bold uppercase text-slate-500">Payment screenshot</p>
								{isPdf(p.proofUrl)
									? <a href={p.proofUrl} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 p-4 text-sm font-semibold underline dark:border-slate-700"><FileText className="h-5 w-5" /> Open the PDF receipt</a>
									// eslint-disable-next-line @next/next/no-img-element
									: <a href={p.proofUrl} target="_blank" rel="noreferrer"><img src={p.proofUrl} alt="Payment screenshot" className="mt-1 max-h-96 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain dark:border-slate-700" /></a>}
							</div>}
						</div>
						{confirmed && p && (
							<button type="button" onClick={() => setShowProof((v) => !v)} aria-expanded={showProof} className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-slate-500 underline underline-offset-2 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"><ChevronDown className={`h-3.5 w-3.5 transition-transform ${showProof ? "rotate-180" : ""}`} /> {showProof ? "Hide payment proof" : "View payment proof"}</button>
						)}
						<div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-700">
							<div className="flex flex-wrap items-center gap-2">
								{pdfUrl
									? <a href={pdfUrl} target="_blank" rel="noreferrer" className={`${btn} min-h-11 border-transparent bg-[#0A2472] px-5 text-white shadow-sm hover:bg-[#071B57]`}><FileText className="h-4 w-4" /> View / Download Ad PDF{confirmed ? " (admin copy, with payment)" : ""}</a>
									: <button type="button" disabled={pdfBusy} onClick={() => void makePdf()} className={`${btn} min-h-11 border-transparent bg-[#0A2472] px-5 text-white shadow-sm hover:bg-[#071B57]`}>{pdfBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} {pdfBusy ? "Generating PDF…" : "Download Ad PDF"}</button>}
								{confirmed && (newsUrl
									? <a href={newsUrl} target="_blank" rel="noreferrer" className={`${btn} min-h-11 border-[#0A2472] text-[#0A2472] hover:bg-[#0A2472]/5 dark:border-sky-300 dark:text-sky-300`}><FileText className="h-4 w-4" /> Newspaper PDF (no prices)</a>
									: <button type="button" disabled={newsBusy} onClick={() => void makeNewsPdf(true)} className={`${btn} min-h-11 border-[#0A2472] text-[#0A2472] hover:bg-[#0A2472]/5 dark:border-sky-300 dark:text-sky-300`}>{newsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />} {newsBusy ? "Preparing…" : "Newspaper PDF (no prices)"}</button>)}
								{confirmed && <>
									<a href={mailtoHref(bb)} className={`${btn} min-h-11 border-slate-300 hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800`}><Mail className="h-4 w-4" /> Send via Email</a>
									<a href={whatsappHref(bb, wa)} target="_blank" rel="noreferrer" className={`${btn} min-h-11 border-emerald-600 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-400 dark:text-emerald-300 dark:hover:bg-emerald-500/10`}><MessageCircle className="h-4 w-4" /> Send via WhatsApp</a>
									<button type="button" onClick={() => void copy()} className={`${btn} min-h-11 border-slate-300 hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800`}>{copied ? <Check className="h-4 w-4 text-emerald-600" /> : <ClipboardCopy className="h-4 w-4" />} {copied ? "Copied" : "Copy Ad Details"}</button>
								</>}
							</div>
							{confirmed && (
								<div className="mt-3 max-w-xs">
									<label htmlFor="bd-wa" className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Newspaper WhatsApp number (optional)</label>
									<input id="bd-wa" inputMode="tel" value={wa} onChange={(e) => saveWa(e.target.value)} placeholder="98xxxxxxxx, or leave blank to pick a contact" className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-800" />
								</div>
							)}
							{confirmed && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Email and WhatsApp links can&apos;t attach files: the message links the price-free Newspaper PDF (no prices, payment or customer details), or download it above and attach it. Only the admin copy contains payment information, so don&apos;t send that one.</p>}
							{!b.adPdfUrl && !pdfUrl && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">This booking was made before PDFs were generated. Download Ad PDF builds one now and saves it for next time.</p>}
						</div>
						{confirmed && (
							<div className="mt-4 space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
								<p className="text-sm font-bold">{sent ? "Already sent to the newspaper" : "Send to newspaper"}</p>
								<div className="grid gap-2 sm:grid-cols-2">
									<div><label htmlFor="bd-ref" className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Newspaper reference (optional)</label><input id="bd-ref" value={ref2} onChange={(e) => setRef2(e.target.value)} maxLength={120} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-800" /></div>
									<div><label htmlFor="bd-note" className="block text-xs font-semibold text-slate-600 dark:text-slate-300">Note (optional)</label><input id="bd-note" value={dnote} onChange={(e) => setDnote(e.target.value)} maxLength={1000} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-800" /></div>
								</div>
								{err && <p role="alert" className="text-sm font-semibold text-red-700">{err}</p>}
								<div className="flex flex-wrap gap-2">
									<button type="button" disabled={busy} onClick={() => void dispatch("send")} className={`${btn} border-transparent bg-[#0A2472] text-white hover:bg-[#071B57]`}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {sent ? "Update sent details" : "Mark as Sent to Newspaper"}</button>
									{sent && <button type="button" disabled={busy} onClick={() => void dispatch("undo")} className={`${btn} border-slate-300 hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800`}>Undo</button>}
								</div>
							</div>
						)}
						{!final && p && (
							<div className="mt-4 space-y-2">
								<label htmlFor="bp-note" className="block text-sm font-semibold">Note (required to reject)</label>
								<textarea id="bp-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm dark:border-slate-600 dark:bg-slate-800" />
								{err && <p role="alert" className="text-sm font-semibold text-red-700">{err}</p>}
								<div className="flex flex-wrap gap-2">
									<button type="button" disabled={busy} onClick={() => void decide("verify")} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Approve payment &amp; confirm booking</button>
									{p.status !== "rejected" && <button type="button" disabled={busy} onClick={() => void decide("reject")} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-red-300 px-4 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-60"><X className="h-4 w-4" /> Reject</button>}
								</div>
							</div>
						)}
					</div>
				</div>
			)}
		</>
	);
}
