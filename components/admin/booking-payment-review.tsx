"use client";

import { Check, FileText, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { syncProofCount } from "@/lib/pending-proofs-event";
import { MP_LABEL, type ManualPayment } from "@/lib/manual-payment";

export interface ReviewBooking { adPdfUrl?: string | null; ref: string; adText: string | null; artworkUrl: string | null; publication: string; adType: string; category: string; customer: string; payment: ManualPayment }

const tone: Record<ManualPayment["status"], string> = {
	pending_verification: "border-amber-300 bg-amber-50 text-amber-900",
	verified: "border-emerald-300 bg-emerald-50 text-emerald-800",
	rejected: "border-red-300 bg-red-50 text-red-800",
};
const isPdf = (u: string) => /\.pdf(\?|$)/i.test(u);

/** Admin Bookings: a status chip that opens the manual-payment review (ad content, net payable, UTR, screenshot, Approve / Reject). */
export function BookingPaymentReview({ b }: { b: ReviewBooking }) {
	const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [note, setNote] = useState("");
	const router = useRouter(), p = b.payment, final = p.status === "verified";

	async function decide(action: "verify" | "reject") {
		if (action === "reject" && !note.trim()) { setErr("Give a reason when rejecting a payment."); return; }
		setBusy(true); setErr("");
		try {
			const r = await fetch(`/api/admin/bookings/${b.ref}/payment`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, note: note.trim() || undefined }) });
			const j = await r.json().catch(() => ({}));
			if (!r.ok) { setErr(j.error ?? "Couldn't update the payment."); return; }
			setOpen(false); router.refresh(); void syncProofCount();
		} catch { setErr("Network error. Try again."); }
		finally { setBusy(false); }
	}

	return (
		<>
			<button type="button" onClick={() => setOpen(true)} className={`rounded-full border px-2.5 py-1 text-xs font-bold whitespace-nowrap ${tone[p.status]}`}>{MP_LABEL[p.status]} · Review</button>
			{open && (
				<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`Payment for ${b.ref}`} onClick={(e) => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
					<div className="max-h-[92vh] w-full max-w-3xl overflow-auto rounded-2xl bg-white p-5 text-slate-900 shadow-xl dark:bg-slate-900 dark:text-white">
						<div className="flex items-start justify-between gap-3">
							<div><h2 className="font-mono text-lg font-extrabold">{b.ref}</h2><p className="text-sm text-slate-600 dark:text-slate-300">{b.customer} · {b.publication} · {b.adType} / {b.category}</p></div>
							<button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
						</div>
						<div className="mt-4 grid gap-4 md:grid-cols-2">
							<div className="space-y-3">
								<div className="rounded-xl border-2 border-[#FFBA08] bg-[#F5FAFF] p-3 dark:bg-[#0A2472]/30"><p className="text-xs font-bold uppercase text-[#0A2472] dark:text-[#FFBA08]">Net payable</p><p className="text-2xl font-extrabold tabular-nums">₹{p.amount.toLocaleString("en-IN")}</p></div>
								<dl className="space-y-1 text-sm">
									<div className="flex justify-between gap-3"><dt className="text-slate-500">Method</dt><dd className="font-semibold">{p.method}</dd></div>
									<div className="flex justify-between gap-3"><dt className="text-slate-500">UTR / reference</dt><dd className="font-mono font-semibold">{p.utr}</dd></div>
									<div className="flex justify-between gap-3"><dt className="text-slate-500">Submitted</dt><dd>{new Date(p.submittedAt).toLocaleString("en-IN")}</dd></div>
									{p.note && <div><dt className="text-slate-500">Note</dt><dd>{p.note}</dd></div>}
								</dl>
								<div><p className="text-xs font-bold uppercase text-slate-500">Ad content</p>
									{b.adText ? <pre className="mt-1 max-h-40 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-2 text-sm whitespace-pre-wrap dark:border-slate-700 dark:bg-slate-800">{b.adText}</pre> : <p className="mt-1 text-sm text-slate-500">No text (artwork ad).</p>}
									{b.artworkUrl && <a href={b.artworkUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-sm font-semibold text-blue-700 underline">Open artwork</a>}
								</div>
							</div>
							<div>
								<p className="text-xs font-bold uppercase text-slate-500">Payment screenshot</p>
								{isPdf(p.proofUrl)
									? <a href={p.proofUrl} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 p-4 text-sm font-semibold underline dark:border-slate-700"><FileText className="h-5 w-5" /> Open the PDF receipt</a>
									// eslint-disable-next-line @next/next/no-img-element
									: <a href={p.proofUrl} target="_blank" rel="noreferrer"><img src={p.proofUrl} alt="Payment screenshot" className="mt-1 max-h-96 w-full rounded-lg border border-slate-200 bg-slate-50 object-contain dark:border-slate-700" /></a>}
							</div>
						</div>
						<div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
							{b.adPdfUrl ? <a href={b.adPdfUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#0A2472] px-4 text-sm font-bold text-[#0A2472] hover:bg-[#0A2472]/5 dark:border-sky-300 dark:text-sky-300"><FileText className="h-4 w-4" /> View / Download Ad PDF</a> : <span className="text-sm text-slate-500">No Ad PDF was generated for this booking.</span>}
						</div>
						{!final && (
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
