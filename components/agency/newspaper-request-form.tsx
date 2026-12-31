"use client";

import { CheckCircle2, Copy, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Input, Select, Textarea } from "@/components/ui/field";
import { newspapers } from "@/data/newspapers";
import { useAuth } from "@/lib/auth";
import { applyOffer, type AgencyOffer } from "@/lib/agency-shared";
import { submitAdPdf } from "@/lib/ad-pdf-submit";
import { formatDate, formatINR } from "@/lib/utils";
import { useSwr } from "@/lib/swr-lite";
import { COMPANY_PAYMENT, PAYMENT_METHODS, type PaymentMethod } from "@/lib/company-payment";
import { NP_ARTWORK_MAX_BYTES, NP_ARTWORK_TYPES, NP_CATEGORIES, NP_PROOF_MAX_BYTES } from "@/lib/newspaper-requests";
import { createClient } from "@/lib/supabase/client";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";

const lbl = "mb-1.5 block text-sm font-semibold text-zinc-800 dark:text-white";
const errCls = "mt-1 text-xs font-semibold text-red-700 dark:text-red-300";
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export interface Uploaded { path: string; name: string; type: string; preview: string | null }

/** Uploads a file to Storage through a one-time signed URL from the server. */
export async function uploadFile(file: File, endpoint: string, purpose: string): Promise<string> {
  const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contentType: file.type, size: file.size, purpose }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Couldn't prepare the upload.");
  const sb = createClient();
  if (!sb) throw new Error("Storage isn't configured.");
  const up = await sb.storage.from(TEMPLATE_BUCKET).uploadToSignedUrl(j.path, j.token, file, { contentType: file.type });
  if (up.error) throw new Error("The upload failed. Try again.");
  return j.path as string;
}

export function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-900">
      <div className="min-w-0"><p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">{label}</p><p className="truncate font-mono text-sm font-semibold text-slate-900 dark:text-white">{value}</p></div>
      <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); } catch { /* clipboard blocked */ } }} className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-300 px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"><Copy className="h-3 w-3" aria-hidden="true" />{done ? "Copied" : "Copy"}</button>
    </div>
  );
}

export function FilePicker({ id, accept, label, hint, value, busy, error, onFile, onRemove }: { id: string; accept: string; label: string; hint: string; value: Uploaded | null; busy: boolean; error?: string; onFile: (f: File) => void; onRemove: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div>
      <label htmlFor={id} className={lbl}>{label}</label>
      <input ref={ref} id={id} type="file" accept={accept} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
      {value ? (
        <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
          {value.preview
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={value.preview} alt="Preview" className="h-16 w-16 rounded-md border border-slate-200 object-cover dark:border-slate-700" />
            : <span className="flex h-16 w-16 items-center justify-center rounded-md bg-slate-100 dark:bg-slate-800"><FileText className="h-6 w-6 text-slate-500" aria-hidden="true" /></span>}
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 dark:text-white">{value.name}</p>
          <button type="button" onClick={() => ref.current?.click()} disabled={busy} className="rounded-md border border-slate-300 px-2 py-1 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800">Replace</button>
          <button type="button" onClick={onRemove} disabled={busy} aria-label="Remove file" className="rounded-md p-1.5 text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
        </div>
      ) : (
        <button type="button" onClick={() => ref.current?.click()} disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 px-3 py-5 text-sm font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}{busy ? "Uploading…" : "Choose a file"}
        </button>
      )}
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      {error && <p role="alert" className={errCls}>{error}</p>}
    </div>
  );
}

export function NewspaperRequestForm() {
  const { user, ready } = useAuth();
  const [centre, setCentre] = useState(""), [phone, setPhone] = useState("");
  const [paperId, setPaperId] = useState(""), [edition, setEdition] = useState("");
  const [category, setCategory] = useState<string>(""), [date, setDate] = useState(""), [matter, setMatter] = useState("");
  const [estimate, setEstimate] = useState("");
  const [art, setArt] = useState<Uploaded | null>(null), [artBusy, setArtBusy] = useState(false);
  const [method, setMethod] = useState<PaymentMethod | "">(""), [amount, setAmount] = useState(""), [ref, setRef] = useState(""), [payDate, setPayDate] = useState("");
  const [proof, setProof] = useState<Uploaded | null>(null), [proofBusy, setProofBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false), [serverErr, setServerErr] = useState(""), [done, setDone] = useState(false);

  useEffect(() => { if (user?.agency_name) setCentre((c) => c || user.agency_name!); }, [user]);
  const paper = useMemo(() => newspapers.find((n) => n.id === paperId), [paperId]);
  const editions = useMemo(() => ["All Editions", "All Kerala", ...(paper?.editions.map((e) => e.name) ?? [])].filter((v, i, a) => a.indexOf(v) === i), [paper]);
  // Amount to pay = the estimate less the partner's own agency offer (same applyOffer maths as checkout). "Amount paid" follows it until the partner edits that field.
  const { data: offerData } = useSwr<AgencyOffer>("/api/agency/offer", { maxAge: 15000 });
  const offerPct = offerData?.approved ? offerData.offerPercent : 0;
  const estNum = Number(estimate), hasEst = estimate.trim() !== "" && Number.isFinite(estNum) && estNum > 0;
  const bill = applyOffer(hasEst ? estNum : 0, offerPct), hasOffer = offerPct > 0 && bill.discount > 0;
  const amountTouched = useRef(false);
  useEffect(() => { if (!amountTouched.current) setAmount(hasEst ? String(bill.net) : ""); }, [hasEst, bill.net]);
  const inr = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const pay = COMPANY_PAYMENT, hasDetails = !!(pay.accountNumber || pay.upiId || pay.qrUrl);

  async function pick(f: File, kind: "art" | "proof") {
    const max = kind === "proof" ? NP_PROOF_MAX_BYTES : NP_ARTWORK_MAX_BYTES;
    const key = kind === "proof" ? "proof" : "art";
    if (!(f.type in NP_ARTWORK_TYPES)) { setErrors((e) => ({ ...e, [key]: "Use a JPG, PNG, WebP or PDF file." })); return; }
    if (f.size > max) { setErrors((e) => ({ ...e, [key]: `The file is too large (max ${max / 1048576} MB).` })); return; }
    setErrors((e) => ({ ...e, [key]: "" }));
    (kind === "proof" ? setProofBusy : setArtBusy)(true);
    try {
      const path = await uploadFile(f, "/api/newspaper-requests/upload-url", kind === "proof" ? "payment" : "artwork");
      const prev = (kind === "proof" ? proof : art)?.preview; if (prev) URL.revokeObjectURL(prev);
      (kind === "proof" ? setProof : setArt)({ path, name: f.name, type: f.type, preview: f.type.startsWith("image/") ? URL.createObjectURL(f) : null });
    } catch (e) { setErrors((x) => ({ ...x, [key]: e instanceof Error ? e.message : "Upload failed." })); }
    finally { (kind === "proof" ? setProofBusy : setArtBusy)(false); }
  }
  const drop = (kind: "art" | "proof") => { const v = kind === "proof" ? proof : art; if (v?.preview) URL.revokeObjectURL(v.preview); (kind === "proof" ? setProof : setArt)(null); };

  function validate() {
    const e: Record<string, string> = {};
    if (centre.trim().length < 2) e.centre = "Enter the centre name.";
    if (!/^(\+?91)?[6-9]\d{9}$/.test(phone.replace(/[\s\-()]/g, ""))) e.phone = "Enter a valid 10-digit mobile number.";
    if (!paperId) e.paper = "Choose a newspaper.";
    if (!edition) e.edition = "Choose an edition.";
    if (!category) e.category = "Choose an ad category.";
    if (!date) e.date = "Choose a publish date."; else if (date < today()) e.date = "The publish date can't be in the past.";
    if (matter.trim().length < 5) e.matter = "Enter the ad matter.";
    if (!method) e.method = "Choose a payment method.";
    if (!(Number(amount) > 0)) e.amount = "Enter the amount paid.";
    if (ref.trim().length < 6) e.ref = "Enter the UTR / transaction reference ID.";
    else if (!/^[A-Za-z0-9\-_/]+$/.test(ref.trim())) e.ref = "The reference ID can only have letters, numbers, - _ /";
    if (!proof) e.proof = "Upload the payment screenshot or receipt.";
    return e;
  }
  const blocked = submitting || artBusy || proofBusy;

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    const e = validate(); setErrors((x) => ({ ...x, ...e, art: x.art })); setServerErr("");
    if (Object.keys(e).length) { document.querySelector<HTMLElement>("[data-np-error]")?.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    setSubmitting(true);
    try {
      const r = await fetch("/api/newspaper-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        akshayaCentreName: centre, contactPhone: phone, newspaperName: paper!.name, edition, adCategory: category, publishDate: date, adMatter: matter,
        artworkPath: art?.path, estimatedAmount: estimate ? Number(estimate) : undefined,
        paymentAmount: Number(amount), paymentMethod: method, transactionRef: ref.trim(), paymentDate: payDate || undefined, paymentScreenshotPath: proof!.path,
      }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setServerErr(j.error ?? `Couldn't submit (${r.status}).`); return; }
      // Release Order / Ad Content PDF for the admin panel: best effort and time-boxed, never blocks the saved request.
      const id = j.request?.id as string | undefined;
      if (id) await Promise.race([submitAdPdf({ kind: "request", ref: id }, {
        title: "Ad Request", subtitle: `Request ${id.slice(0, 8).toUpperCase()}  ·  ${centre.trim()}`, badge: "VERIFICATION PENDING",
        sections: [
          { heading: "Request", rows: [["Request ID", id], ["Newspaper", paper!.name], ["Edition", edition], ["Category", category], ["Publish date", formatDate(date)], ["Submitted", new Date().toLocaleString("en-IN")]] },
          { heading: "Akshaya centre", rows: [["Centre name", centre.trim()], ["Mobile", phone.trim()]] },
          { heading: "Ad / news content", text: matter.trim() },
          { heading: "Payment", rows: [...(hasEst ? [["Estimated amount", formatINR(estNum, { decimals: true })] as [string, string]] : []), ...(hasOffer ? [[`Agency offer (−${bill.percent}%)`, `−${formatINR(bill.discount, { decimals: true })}`] as [string, string]] : []), ["Amount paid", formatINR(Number(amount), { decimals: true })], ["Payment method", String(method)], ["UTR / transaction ID", ref.trim()], ["Payment status", "Verification pending"]] },
        ],
      }), new Promise<boolean>((r) => setTimeout(() => r(false), 15_000))]);
      setDone(true);
    } catch { setServerErr("Network error. Check your connection and try again."); }
    finally { setSubmitting(false); }
  }

  if (!ready) return null;
  if (done) return (
    <div className="mx-auto max-w-lg px-6 py-20 text-center">
      <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden="true" />
      <h1 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">Request submitted</h1>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-200">Our team will verify your payment and then approve the ad. You don&apos;t need to do anything else.</p>
      <Link href="/agency/dashboard" className="mt-5 inline-block rounded-lg bg-blue-700 px-5 py-2.5 text-sm font-bold text-white">Back to dashboard</Link>
    </div>
  );

  const fe = (k: string) => errors[k] ? <p role="alert" data-np-error className={errCls}>{errors[k]}</p> : null;
  const card = "rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-900";
  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <p className="font-mono text-[11px] font-bold tracking-[0.2em] text-blue-700 uppercase dark:text-sky-300">Akshaya partner</p>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white">Newspaper Ad Request</h1>
        <p className="text-sm text-slate-600 dark:text-slate-200">Fill in the ad details, pay, and upload the payment proof. We verify the payment before the ad goes to the newspaper.</p>
      </div>

      <section className={`${card} grid gap-4 sm:grid-cols-2`} aria-label="Ad details">
        <div><label htmlFor="np-centre" className={lbl}>Akshaya centre name</label><Input id="np-centre" value={centre} maxLength={120} onChange={(e) => setCentre(e.target.value)} />{fe("centre")}</div>
        <div><label htmlFor="np-phone" className={lbl}>Contact phone</label><Input id="np-phone" inputMode="tel" value={phone} maxLength={16} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit mobile" />{fe("phone")}</div>
        <div><label htmlFor="np-paper" className={lbl}>Newspaper</label><Select id="np-paper" value={paperId} onChange={(e) => { setPaperId(e.target.value); setEdition(""); }}><option value="">Select…</option>{newspapers.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}</Select>{fe("paper")}</div>
        <div><label htmlFor="np-edition" className={lbl}>Edition</label><Select id="np-edition" value={edition} disabled={!paper} onChange={(e) => setEdition(e.target.value)}><option value="">{paper ? "Select…" : "Choose a newspaper first"}</option>{editions.map((n) => <option key={n}>{n}</option>)}</Select>{fe("edition")}</div>
        <div><label htmlFor="np-cat" className={lbl}>Ad category</label><Select id="np-cat" value={category} onChange={(e) => setCategory(e.target.value)}><option value="">Select…</option>{NP_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select>{fe("category")}</div>
        <div><label htmlFor="np-date" className={lbl}>Publish date</label><Input id="np-date" type="date" min={today()} value={date} onChange={(e) => setDate(e.target.value)} />{fe("date")}</div>
        <div className="sm:col-span-2"><label htmlFor="np-matter" className={lbl}>Ad matter</label><Textarea id="np-matter" rows={5} maxLength={5000} value={matter} onChange={(e) => setMatter(e.target.value)} />{fe("matter")}</div>
        <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
          <FilePicker id="np-art" accept="image/png,image/jpeg,image/webp,application/pdf" label="Artwork (optional)" hint="JPG, PNG, WebP or PDF, up to 10 MB." value={art} busy={artBusy} error={errors.art} onFile={(f) => void pick(f, "art")} onRemove={() => drop("art")} />
          <div><label htmlFor="np-est" className={lbl}>Estimated amount (₹, optional)</label><Input id="np-est" type="number" inputMode="decimal" min={0} value={estimate} onChange={(e) => setEstimate(e.target.value)} /></div>
        </div>
      </section>

      <section className={`${card} space-y-4`} aria-labelledby="np-pay-h">
        <h2 id="np-pay-h" className="flex items-center gap-2 text-lg font-extrabold text-slate-900 dark:text-white"><Paperclip className="h-5 w-5" aria-hidden="true" /> Account Payment &amp; Proof Upload</h2>
        <div className="rounded-xl border-2 border-[#FFBA08] bg-[#F5FAFF] p-4 dark:border-[#FFBA08]/60 dark:bg-[#0A2472]/30" aria-live="polite">
          {hasEst ? (
            <div className="space-y-1.5 text-sm">
              {hasOffer && <>
                <div className="flex justify-between text-slate-600 dark:text-slate-300"><span>Estimated amount</span><span className="font-semibold tabular">{inr(bill.gross)}</span></div>
                <div className="flex justify-between font-semibold text-emerald-700 dark:text-emerald-300"><span>Agency offer (−{bill.percent}%)</span><span className="tabular">−{inr(bill.discount)}</span></div>
              </>}
              <div className="flex items-baseline justify-between gap-3 border-t border-[#BAE6FD] pt-2 dark:border-white/15">
                <span className="text-sm font-bold uppercase tracking-wide text-[#0A2472] dark:text-[#FFBA08]">Amount to pay</span>
                <span className="text-2xl font-extrabold tabular text-[#0A2472] dark:text-white">{inr(bill.net)}</span>
              </div>
            </div>
          ) : <p className="text-sm text-slate-600 dark:text-slate-300"><span className="font-bold text-[#0A2472] dark:text-[#FFBA08]">Amount to pay:</span> Enter the estimated amount above to see the payable total.</p>}
        </div>
        {hasDetails ? (
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <CopyRow label="Account name" value={pay.accountName} /><CopyRow label="Account number" value={pay.accountNumber} /><CopyRow label="IFSC" value={pay.ifsc} /><CopyRow label="Bank" value={pay.bankName} /><CopyRow label="UPI ID" value={pay.upiId} />
            </div>
            {pay.qrUrl && <div className="mx-auto w-40 shrink-0 text-center"><Image src={pay.qrUrl} alt="UPI QR code" width={160} height={160} unoptimized className="h-40 w-40 rounded-lg border border-slate-200 bg-white object-contain p-1 dark:border-slate-700" /><p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Scan to pay</p></div>}
          </div>
        ) : <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">Payment details aren&apos;t configured yet. Please contact the admin for the account / UPI details before paying.</p>}

        <div className="grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="np-method" className={lbl}>Payment method</label><Select id="np-method" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}><option value="">Select…</option>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</Select>{fe("method")}</div>
          <div><label htmlFor="np-amt" className={lbl}>Amount paid (₹)</label><Input id="np-amt" type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => { amountTouched.current = true; setAmount(e.target.value); }} />{fe("amount")}</div>
          <div><label htmlFor="np-ref" className={lbl}>UTR / Transaction reference ID</label><Input id="np-ref" value={ref} maxLength={40} onChange={(e) => setRef(e.target.value)} autoComplete="off" />{fe("ref")}</div>
          <div><label htmlFor="np-pdate" className={lbl}>Payment date (optional)</label><Input id="np-pdate" type="date" max={today()} value={payDate} onChange={(e) => setPayDate(e.target.value)} /></div>
        </div>
        <FilePicker id="np-proof" accept="image/png,image/jpeg,image/webp,application/pdf" label="Payment screenshot / receipt" hint="JPG, PNG, WebP or PDF, up to 5 MB." value={proof} busy={proofBusy} error={errors.proof} onFile={(f) => void pick(f, "proof")} onRemove={() => drop("proof")} />
      </section>

      {serverErr && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{serverErr}</p>}
      <button type="submit" disabled={blocked} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-700 px-6 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60">{submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Submit Request</button>
      {(artBusy || proofBusy) && <p className="text-xs text-slate-500 dark:text-slate-400">Waiting for the upload to finish…</p>}
    </form>
  );
}
