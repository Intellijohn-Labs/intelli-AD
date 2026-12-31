"use client";

import { BadgeCheck, CheckCircle2, Copy, ExternalLink, FileText, Loader2, Newspaper, Paperclip, Search, Send, X, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { NP_COUNT_EVENT, NP_PAY_LABEL, type NewspaperRequest, type NpPayStatus, type NpStatus } from "@/lib/newspaper-requests";

type Tab = "pending" | "approved" | "published" | "rejected" | "all";
const TABS: { key: Tab; label: string }[] = [{ key: "pending", label: "Pending" }, { key: "approved", label: "Approved" }, { key: "published", label: "Published" }, { key: "rejected", label: "Rejected" }, { key: "all", label: "All" }];
type Counts = Record<NpStatus | "all", number>;
const PILL: Record<NpStatus, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  approved: "bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300",
  published: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  rejected: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
};
const PAY_PILL: Record<NpPayStatus, string> = {
  pending_verification: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  verified: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  rejected: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
};
const fmtDate = (d: string) => new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
const fmtDateTime = (d: string) => new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const isPdf = (u: string) => /\.pdf(\?|$)/i.test(u);

function PayPill({ s }: { s: NpPayStatus }) { return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap ${PAY_PILL[s]}`}>{NP_PAY_LABEL[s]}</span>; }
function StatusPill({ s }: { s: NpStatus }) { return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${PILL[s]}`}>{s}</span>; }

/** /admin/newspaper-requests: incoming Akshaya newspaper ad requests with filter tabs, search and a review drawer. */
export function NewspaperRequests() {
  const [tab, setTab] = useState<Tab>("pending");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<NewspaperRequest[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const seq = useRef(0);

  const load = useCallback(async (status: Tab, search: string) => {
    const my = ++seq.current;
    setLoading(true); setErr("");
    try {
      const r = await fetch(`/api/admin/newspaper-requests?status=${status}&q=${encodeURIComponent(search)}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (my !== seq.current) return; // a newer request is in flight
      if (!r.ok) { setErr(j.error ?? `Couldn't load requests (${r.status}).`); setRows([]); return; }
      setRows(j.requests); setCounts(j.counts);
      window.dispatchEvent(new CustomEvent(NP_COUNT_EVENT, { detail: j.counts.pending }));
    } catch { if (my === seq.current) setErr("Network error. Check your connection and try again."); }
    finally { if (my === seq.current) setLoading(false); }
  }, []);

  useEffect(() => { const t = setTimeout(() => void load(tab, q), q ? 300 : 0); return () => clearTimeout(t); }, [tab, q, load]);

  const open = rows.find((r) => r.id === openId) ?? null;
  // A payment decision keeps the drawer open (the next step is usually approving); an ad decision closes it.
  const onUpdated = (keepOpen: boolean) => { if (!keepOpen) setOpenId(null); void load(tab, q); };

  return (
    <div>
      <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-[-0.03em] text-slate-900 dark:text-white"><Newspaper className="h-6 w-6" aria-hidden="true" /> Newspaper Requests</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Newspaper ad requests from Akshaya centres. Review the matter and artwork, then approve, mark as published, or reject with a reason.</p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="Filter by status" className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
          {TABS.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} type="button" onClick={() => setTab(t.key)} className={`touch-comfort inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-bold transition-colors ${tab === t.key ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
              {t.label}
              {counts && <span className={`rounded-full px-1.5 text-[11px] ${tab === t.key ? "bg-white/20 dark:bg-slate-900/15" : t.key === "pending" && counts.pending > 0 ? "bg-[#D12014] text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{counts[t.key]}</span>}
            </button>
          ))}
        </div>
        <label className="relative ml-auto w-full sm:w-72">
          <span className="sr-only">Search requests</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search centre, phone, newspaper…" className="h-10 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-900 dark:text-white" />
        </label>
      </div>

      {err && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{err}</p>}

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <table className="w-full min-w-[64rem] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs tracking-wide text-slate-500 uppercase dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
            <tr><th className="px-4 py-3">Centre</th><th className="px-4 py-3">Newspaper</th><th className="px-4 py-3">Category</th><th className="px-4 py-3">Publish date</th><th className="px-4 py-3">Amount</th><th className="px-4 py-3">Submitted</th><th className="px-4 py-3">Ad status</th><th className="px-4 py-3">Payment</th></tr>
          </thead>
          <tbody>
            {loading && rows.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500"><Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="Loading" /></td></tr>}
            {!loading && !err && rows.length === 0 && <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">{q ? "No requests match your search." : tab === "all" ? "No newspaper requests yet." : `No ${tab} requests.`}</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className={`cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/50 ${loading ? "opacity-60" : ""}`} onClick={() => setOpenId(r.id)}>
                <td className="px-4 py-3"><button type="button" onClick={(e) => { e.stopPropagation(); setOpenId(r.id); }} className="text-left font-bold text-slate-900 hover:underline dark:text-white">{r.akshaya_centre_name}</button><div className="text-xs text-slate-500 dark:text-slate-400">{r.contact_phone}</div></td>
                <td className="px-4 py-3 text-slate-800 dark:text-slate-200">{r.newspaper_name}<div className="text-xs text-slate-500 dark:text-slate-400">{r.edition}</div></td>
                <td className="px-4 py-3 text-slate-800 dark:text-slate-200">{r.ad_category}</td>
                <td className="px-4 py-3 whitespace-nowrap text-slate-800 dark:text-slate-200">{fmtDate(r.publish_date)}</td>
                <td className="px-4 py-3 whitespace-nowrap text-slate-800 dark:text-slate-200">{r.estimated_amount != null ? `₹${Number(r.estimated_amount).toLocaleString("en-IN")}` : "—"}</td>
                <td className="px-4 py-3 whitespace-nowrap text-slate-500 dark:text-slate-400">{fmtDateTime(r.created_at)}</td>
                <td className="px-4 py-3"><StatusPill s={r.status} /></td>
                <td className="px-4 py-3"><PayPill s={r.payment_status} />{r.payment_screenshot_url && <button type="button" onClick={(e) => { e.stopPropagation(); setOpenId(r.id); }} className="mt-1 flex items-center gap-1 text-xs font-bold text-[#D12014] underline underline-offset-2 dark:text-sky-300"><Paperclip className="h-3 w-3" aria-hidden="true" />View Proof</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length >= 500 && <p className="mt-2 text-xs text-slate-500">Showing the newest 500. Use search to narrow down.</p>}

      {open && <RequestDrawer key={open.id} r={open} onClose={() => setOpenId(null)} onUpdated={onUpdated} />}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">{label}</dt><dd className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">{children}</dd></div>;
}

function RequestDrawer({ r, onClose, onUpdated }: { r: NewspaperRequest; onClose: () => void; onUpdated: (keepOpen: boolean) => void }) {
  const [note, setNote] = useState(r.admin_note ?? "");
  const [rejecting, setRejecting] = useState(false);
  const [payNote, setPayNote] = useState(r.payment_note ?? "");
  const [payRejecting, setPayRejecting] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !busy) { if (zoom) setZoom(false); else onClose(); } };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, busy, zoom]);

  async function act(status: "approved" | "rejected" | "published") {
    if (status === "rejected" && !note.trim()) { setErr("Give a reason before rejecting."); return; }
    setBusy(status); setErr("");
    try {
      const res = await fetch(`/api/admin/newspaper-requests/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, admin_note: note.trim() || undefined }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error ?? `Couldn't update (${res.status}).`); return; }
      onUpdated(false);
    } catch { setErr("Network error. Try again."); }
    finally { setBusy(null); }
  }

  async function actPay(payment_status: "verified" | "rejected") {
    if (payment_status === "rejected" && !payNote.trim()) { setErr("Give a reason before rejecting the payment."); return; }
    setBusy(`pay-${payment_status}`); setErr("");
    try {
      const res = await fetch(`/api/admin/newspaper-requests/${r.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payment_status, payment_note: payNote.trim() || undefined }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error ?? `Couldn't update the payment (${res.status}).`); return; }
      setPayRejecting(false); onUpdated(true);
    } catch { setErr("Network error. Try again."); }
    finally { setBusy(null); }
  }

  async function copyRef() { try { await navigator.clipboard.writeText(r.transaction_ref); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { setErr("Couldn't copy. Select the reference and copy it manually."); } }

  const paid = r.payment_status === "verified";
  const proof = r.payment_screenshot_url, proofPdf = !!proof && isPdf(proof);
  const can = { approve: r.status === "pending" || r.status === "rejected", publish: r.status === "approved", reject: r.status === "pending" || r.status === "approved" };
  const art = r.artwork_url;
  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={`Request from ${r.akshaya_centre_name}`}>
      <button type="button" aria-label="Close" tabIndex={-1} onClick={() => !busy && onClose()} className="absolute inset-0 bg-black/50" />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-700">
          <div><h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{r.akshaya_centre_name}</h2><div className="mt-1 flex items-center gap-2"><StatusPill s={r.status} /><span className="text-xs text-slate-500 dark:text-slate-400">Submitted {fmtDateTime(r.created_at)}</span></div></div>
          <button ref={closeRef} type="button" onClick={onClose} disabled={!!busy} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          <dl className="grid grid-cols-2 gap-4">
            <Field label="Akshaya centre">{r.akshaya_centre_name}</Field>
            <Field label="Contact phone"><a href={`tel:${r.contact_phone}`} className="underline underline-offset-2">{r.contact_phone}</a></Field>
            <Field label="Newspaper">{r.newspaper_name}</Field>
            <Field label="Edition">{r.edition}</Field>
            <Field label="Ad category">{r.ad_category}</Field>
            <Field label="Publish date">{fmtDate(r.publish_date)}</Field>
            <Field label="Estimated amount">{r.estimated_amount != null ? `₹${Number(r.estimated_amount).toLocaleString("en-IN")}` : "—"}</Field>
            <Field label="Last updated">{fmtDateTime(r.updated_at)}</Field>
          </dl>

          <section>
            <h3 className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">Ad matter</h3>
            <p className="mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm whitespace-pre-wrap text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">{r.ad_matter}</p>
          </section>

          <section>
            <h3 className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">Artwork</h3>
            {!art ? <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">No artwork attached.</p> : (
              <div className="mt-1">
                {isPdf(art)
                  ? <div className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700"><FileText className="h-5 w-5 text-slate-500" aria-hidden="true" /> PDF artwork</div>
                  // eslint-disable-next-line @next/next/no-img-element
                  : <a href={art} target="_blank" rel="noopener noreferrer"><img src={art} alt="Attached artwork" className="max-h-72 w-full rounded-lg border border-slate-200 bg-white object-contain dark:border-slate-700" /></a>}
                <div className="mt-2 flex gap-3 text-sm font-bold">
                  <a href={art} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#D12014] underline underline-offset-2 dark:text-sky-300"><ExternalLink className="h-4 w-4" aria-hidden="true" /> Open</a>
                  <a href={art} download className="text-slate-700 underline underline-offset-2 dark:text-slate-200">Download</a>
                </div>
              </div>
            )}
          </section>

          <section aria-labelledby="np-pay-h" className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
            <div className="flex items-center justify-between gap-2"><h3 id="np-pay-h" className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-white"><BadgeCheck className="h-4 w-4" aria-hidden="true" /> Payment Verification</h3><PayPill s={r.payment_status} /></div>
            <dl className="mt-3 grid grid-cols-2 gap-3">
              <Field label="Amount paid">₹{Number(r.payment_amount).toLocaleString("en-IN")}</Field>
              <Field label="Payment method">{r.payment_method ?? "—"}</Field>
              <Field label="UTR / Transaction ref"><span className="break-all font-mono">{r.transaction_ref || "—"}</span>{r.transaction_ref && <button type="button" onClick={() => void copyRef()} className="ml-2 inline-flex items-center gap-1 rounded-md border border-slate-300 px-1.5 py-0.5 align-middle text-[11px] font-bold text-slate-700 hover:bg-white dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"><Copy className="h-3 w-3" aria-hidden="true" />{copied ? "Copied" : "Copy"}</button>}</Field>
              <Field label="Payment date">{r.payment_date ? fmtDate(r.payment_date) : "Not given"}</Field>
              {r.payment_verified_at && <Field label="Verified at">{fmtDateTime(r.payment_verified_at)}</Field>}
            </dl>
            {r.estimated_amount != null && Number(r.estimated_amount) !== Number(r.payment_amount) && <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-300">Paid amount differs from the estimate (₹{Number(r.estimated_amount).toLocaleString("en-IN")}).</p>}
            <div className="mt-3">
              <h4 className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">Screenshot / receipt</h4>
              {!proof ? <p className="mt-1 text-sm text-red-700 dark:text-red-300">No proof was uploaded.</p> : (
                <div className="mt-1">
                  {proofPdf
                    ? <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"><FileText className="h-5 w-5 text-slate-500" aria-hidden="true" /> PDF receipt</div>
                    // eslint-disable-next-line @next/next/no-img-element
                    : <button type="button" onClick={() => setZoom(true)} aria-label="Enlarge payment screenshot" className="block w-full cursor-zoom-in"><img src={proof} alt="Payment screenshot" className="max-h-56 w-full rounded-lg border border-slate-200 bg-white object-contain dark:border-slate-700" /></button>}
                  <div className="mt-2 flex gap-3 text-sm font-bold">
                    {proofPdf ? <a href={proof} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#D12014] underline underline-offset-2 dark:text-sky-300"><ExternalLink className="h-4 w-4" aria-hidden="true" /> Open</a> : <button type="button" onClick={() => setZoom(true)} className="text-[#D12014] underline underline-offset-2 dark:text-sky-300">Enlarge</button>}
                    <a href={proof} download className="text-slate-700 underline underline-offset-2 dark:text-slate-200">Download</a>
                  </div>
                </div>
              )}
            </div>
            {r.payment_status === "rejected" && r.payment_note && <p className="mt-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-300"><b>Rejected:</b> {r.payment_note}</p>}
            {r.status !== "published" && (
              <div className="mt-3">
                {(payRejecting || r.payment_status !== "verified") && <textarea aria-label="Payment note" value={payNote} onChange={(e) => { setPayNote(e.target.value); setErr(""); }} maxLength={1000} rows={2} placeholder={payRejecting ? "Why is the payment being rejected? (required)" : "Payment note (optional)"} className="mb-2 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-950 dark:text-white" />}
                <div className="flex flex-wrap gap-2">
                  {r.payment_status !== "verified" && <button type="button" disabled={!!busy || !proof} onClick={() => void actPay("verified")} className="touch-comfort inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">{busy === "pay-verified" ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" aria-hidden="true" />}Verify Payment</button>}
                  {r.payment_status !== "rejected" && (payRejecting
                    ? <><button type="button" disabled={!!busy} onClick={() => void actPay("rejected")} className="touch-comfort inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-red-700 px-4 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-60">{busy === "pay-rejected" ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" aria-hidden="true" />}Confirm reject payment</button><button type="button" disabled={!!busy} onClick={() => { setPayRejecting(false); setErr(""); }} className="min-h-10 rounded-lg px-3 text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700">Cancel</button></>
                    : <button type="button" disabled={!!busy} onClick={() => setPayRejecting(true)} className="touch-comfort inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-300 px-4 text-sm font-bold text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10"><XCircle className="h-4 w-4" aria-hidden="true" />Reject Payment</button>)}
                </div>
              </div>
            )}
          </section>

          <section>
            <label htmlFor="np-note" className="text-[11px] font-bold tracking-wide text-slate-500 uppercase dark:text-slate-400">Admin note{rejecting ? " (reason, required)" : " (optional)"}</label>
            <textarea id="np-note" value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} maxLength={1000} rows={3} disabled={r.status === "published"} placeholder={rejecting ? "Why is this request being rejected?" : "Visible to admins; shown to the centre with the decision."} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-600 dark:bg-slate-950 dark:text-white" />
          </section>
          {err && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm font-semibold text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">{err}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 p-4 dark:border-slate-700">
          {r.ad_pdf_url && <a href={r.ad_pdf_url} target="_blank" rel="noopener noreferrer" className="touch-comfort inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-[#0A2472] px-4 text-sm font-bold text-[#0A2472] hover:bg-[#0A2472]/5 dark:border-sky-300 dark:text-sky-300"><FileText className="h-4 w-4" aria-hidden="true" /> View / Download Ad PDF</a>}
          {!paid && (can.approve || can.publish) && <p className="w-full text-xs font-semibold text-amber-700 dark:text-amber-300">{r.payment_status === "rejected" ? "The payment was rejected." : "Payment not verified yet."} Verify the payment above to enable Approve / Mark as Published.</p>}
          {r.status === "published" && <p className="text-sm text-slate-500 dark:text-slate-400">This request is published. No further action.</p>}
          {can.approve && <button type="button" disabled={!!busy || !paid} title={paid ? undefined : "Verify the payment first"} onClick={() => void act("approved")} className="touch-comfort inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-sky-700 px-4 text-sm font-bold text-white hover:bg-sky-800 disabled:opacity-60">{busy === "approved" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}{r.status === "rejected" ? "Reconsider & approve" : "Approve"}</button>}
          {can.publish && <button type="button" disabled={!!busy || !paid} title={paid ? undefined : "Verify the payment first"} onClick={() => void act("published")} className="touch-comfort inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60">{busy === "published" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" aria-hidden="true" />}Mark as Published</button>}
          {can.reject && (rejecting
            ? <><button type="button" disabled={!!busy} onClick={() => void act("rejected")} className="touch-comfort inline-flex min-h-10 items-center gap-1.5 rounded-lg bg-red-700 px-4 text-sm font-bold text-white hover:bg-red-800 disabled:opacity-60">{busy === "rejected" ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" aria-hidden="true" />}Confirm reject</button><button type="button" disabled={!!busy} onClick={() => { setRejecting(false); setErr(""); }} className="min-h-10 rounded-lg px-3 text-sm font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">Cancel</button></>
            : <button type="button" disabled={!!busy} onClick={() => { setRejecting(true); document.getElementById("np-note")?.focus(); }} className="touch-comfort inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-red-300 px-4 text-sm font-bold text-red-700 hover:bg-red-50 dark:border-red-500/40 dark:text-red-300 dark:hover:bg-red-500/10"><XCircle className="h-4 w-4" aria-hidden="true" />Reject with reason</button>)}
        </div>
      </aside>
      {zoom && proof && !proofPdf && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4" role="dialog" aria-modal="true" aria-label="Payment screenshot">
          <button type="button" aria-label="Close preview" onClick={() => setZoom(false)} className="absolute inset-0 cursor-zoom-out" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={proof} alt="Payment screenshot, enlarged" className="relative max-h-full max-w-full rounded-lg object-contain" />
          <div className="absolute top-4 right-4 flex gap-2"><a href={proof} download className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-slate-900">Download</a><button type="button" onClick={() => setZoom(false)} aria-label="Close preview" className="rounded-lg bg-white p-2 text-slate-900"><X className="h-5 w-5" /></button></div>
        </div>
      )}
    </div>
  );
}
