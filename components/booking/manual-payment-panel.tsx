"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { CopyRow, FilePicker, uploadFile, type Uploaded } from "@/components/agency/newspaper-request-form";
import { Input } from "@/components/ui/field";
import { COMPANY_PAYMENT } from "@/lib/company-payment";
import { MP_PROOF_MAX_BYTES, MP_REF_RE } from "@/lib/manual-payment";
import { formatINR } from "@/lib/utils";

export interface ProofValue { utr: string; proof: Uploaded | null }
export const emptyProof: ProofValue = { utr: "", proof: null };
const TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"];

/** Returns an error message for the manual-payment fields, or "" when they're complete. */
export function proofError(v: ProofValue): string {
	if (!MP_REF_RE.test(v.utr.trim())) return "Enter the UTR / transaction reference ID you got after paying (6-40 letters, numbers, - _ /).";
	if (!v.proof) return "Upload your payment screenshot or receipt.";
	return "";
}

/** UPI / bank-transfer payment block for Review & Pay: amount, company QR + bank details, UTR and screenshot upload. */
export function ManualPaymentPanel({ net, gross, offerPct, value, onChange, disabled, showErrors }: { net: number; gross: number; offerPct: number; value: ProofValue; onChange: (v: ProofValue) => void; disabled?: boolean; showErrors?: boolean }) {
	const pay = COMPANY_PAYMENT, hasDetails = !!(pay.accountNumber || pay.upiId || pay.qrUrl);
	const [busy, setBusy] = useState(false), [fileErr, setFileErr] = useState("");
	const hasOffer = offerPct > 0 && gross > net;
	const err = showErrors ? proofError(value) : "";
	useEffect(() => () => { if (value.proof?.preview) URL.revokeObjectURL(value.proof.preview); }, []); // eslint-disable-line react-hooks/exhaustive-deps

	async function pick(f: File) {
		setFileErr("");
		if (!TYPES.includes(f.type)) { setFileErr("Use a JPG, PNG, WebP or PDF file."); return; }
		if (f.size > MP_PROOF_MAX_BYTES) { setFileErr("The file is too large (max 5 MB)."); return; }
		setBusy(true);
		try {
			const path = await uploadFile(f, "/api/bookings/payment-proof/upload-url", "payment");
			if (value.proof?.preview) URL.revokeObjectURL(value.proof.preview);
			onChange({ ...value, proof: { path, name: f.name, type: f.type, preview: f.type.startsWith("image/") ? URL.createObjectURL(f) : null } });
		} catch (e) { setFileErr(e instanceof Error ? e.message : "Upload failed."); }
		finally { setBusy(false); }
	}
	const drop = () => { if (value.proof?.preview) URL.revokeObjectURL(value.proof.preview); onChange({ ...value, proof: null }); };

	return (
		<div className="mt-3 space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900/60" data-manual-payment>
			<div className="rounded-xl border-2 border-[#FFBA08] bg-[#F5FAFF] p-4 dark:border-[#FFBA08]/60 dark:bg-[#0A2472]/30" aria-live="polite">
				{hasOffer && <p className="mb-1 flex justify-between text-sm text-slate-600 dark:text-slate-300"><span>Subtotal {formatINR(gross, { decimals: true })} · Agency offer −{offerPct}%</span></p>}
				<div className="flex items-baseline justify-between gap-3">
					<span className="text-sm font-bold uppercase tracking-wide text-[#0A2472] dark:text-[#FFBA08]">Net payable</span>
					<span className="text-2xl font-extrabold tabular-nums text-[#0A2472] dark:text-white">{formatINR(net, { decimals: true })}</span>
				</div>
				<p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Pay exactly this amount using the QR or bank details below, then enter the UTR and upload the screenshot.</p>
			</div>
			{hasDetails ? (
				<div className="grid gap-4 sm:grid-cols-[1fr_auto]">
					<div className="space-y-2">
						<CopyRow label="Account name" value={pay.accountName} /><CopyRow label="Account number" value={pay.accountNumber} /><CopyRow label="IFSC" value={pay.ifsc} /><CopyRow label="Bank" value={pay.bankName} /><CopyRow label="UPI ID" value={pay.upiId} />
					</div>
					{pay.qrUrl && <div className="mx-auto w-40 shrink-0 text-center"><Image src={pay.qrUrl} alt="UPI QR code" width={160} height={160} unoptimized className="h-40 w-40 rounded-lg border border-slate-200 bg-white object-contain p-1 dark:border-slate-700" /><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Scan to pay</p></div>}
				</div>
			) : <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">Payment details aren&apos;t configured yet. Please contact the admin for the account / UPI details.</p>}
			<div className="grid gap-4 sm:grid-cols-2">
				<div>
					<label htmlFor="mp-utr" className="mb-1.5 block text-sm font-semibold text-zinc-800 dark:text-white">UTR / Transaction reference ID</label>
					<Input id="mp-utr" value={value.utr} maxLength={40} disabled={disabled} autoComplete="off" onChange={(e) => onChange({ ...value, utr: e.target.value })} aria-invalid={!!err && !MP_REF_RE.test(value.utr.trim())} />
				</div>
				<FilePicker id="mp-proof" accept="image/png,image/jpeg,image/webp,application/pdf" label="Payment screenshot / receipt" hint="JPG, PNG, WebP or PDF, up to 5 MB." value={value.proof} busy={busy} error={fileErr} onFile={(f) => void pick(f)} onRemove={drop} />
			</div>
			{err && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-300">{err}</p>}
			{busy && <p className="text-xs text-slate-500 dark:text-slate-400">Uploading…</p>}
		</div>
	);
}
