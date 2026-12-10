"use client";

import { Download, Eye, FileUp, Loader2, Plus, Send, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { Input, Textarea } from "@/components/ui/field";
import { usePopup, useToast } from "@/components/ui/toast";
import { indianMobile, MAX_RECIPIENTS, SAMPLE_CAMPAIGN_CSV, type SendDiag } from "@/lib/campaign";
import { cn } from "@/lib/utils";
import { guestsFromCsv, newId, parseGuests, type Guest } from "@/lib/wedding";

export type RowStatus = "pending" | "generating" | "sending" | "sent" | "failed";
export interface CampaignRow { id: string; name: string; place: string; phone: string; status: RowStatus; error?: string; /** Structured Waau / Meta error fields when a send failed. */ diag?: SendDiag; at?: string }

/** What the status pill shows: pending rows are "Ready" (valid number) or "Invalid number". */
export function viewStatus(r: CampaignRow): "ready" | "invalid" | Exclude<RowStatus, "pending"> {
  return r.status === "pending" ? (indianMobile(r.phone) ? "ready" : "invalid") : r.status;
}
const LABEL = { ready: "Ready", invalid: "Invalid number", generating: "Generating…", sending: "Sending…", sent: "Sent", failed: "Failed" } as const;
const TONE = {
  ready: "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200", invalid: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200",
  generating: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200", sending: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200",
  sent: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200", failed: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200",
} as const;
const btn = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800";
/** "+91 98470 12345" for a valid number, so the table always shows one clean format. */
const pretty = (raw: string) => { const p = indianMobile(raw); return p ? `+91 ${p.slice(2, 7)} ${p.slice(7)}` : raw; };

/**
 * The Invitation Studio's guest table, adapted for admin campaigns (no wallet): add / import / paste / clear toolbar and inline-editable rows
 * with a status pill, Preview (eye), Send-this-row and Delete. Pending numbers are normalised to +91 when you leave the field.
 */
export function CampaignRecipients({ rows, onChange, busy, canSend, onSend, onPreview, previewId }: {
  rows: CampaignRow[];
  onChange: React.Dispatch<React.SetStateAction<CampaignRow[]>>;
  /** A batch or a single send is in progress: row actions that would race with it are disabled. */
  busy: boolean;
  /** Per-row Send is allowed (the page has a poster and a valid template). */
  canSend: boolean;
  onSend: (r: CampaignRow) => void;
  onPreview: (r: CampaignRow) => void;
  previewId: string | null;
}) {
  const toast = useToast(), popup = usePopup();
  const fileRef = useRef<HTMLInputElement>(null);
  const [limit, setLimit] = useState(50); // long lists render a page at a time so 1,000 rows stay responsive
  const [paste, setPaste] = useState(""), [showPaste, setShowPaste] = useState(false);
  const shown = rows.slice(0, limit);
  const patch = (id: string, p: Partial<CampaignRow>) => onChange((cur) => cur.map((r) => (r.id === id ? { ...r, ...p } : r)));
  const room = () => Math.max(0, MAX_RECIPIENTS - rows.length);

  /** Adds imported rows, dropping repeats of numbers already in the table (or earlier in the batch) and honouring the 1,000 cap. */
  function addMany(list: { name: string; place: string; phone: string }[], source: string) {
    const seen = new Set(rows.map((r) => indianMobile(r.phone)).filter(Boolean));
    let dup = 0, invalid = 0;
    const fresh: CampaignRow[] = [];
    for (const g of list) {
      const p = indianMobile(g.phone);
      if (p && seen.has(p)) { dup++; continue; }
      if (p) seen.add(p); else invalid++;
      fresh.push({ id: newId(), name: g.name.trim().slice(0, 80), place: g.place.trim().slice(0, 80), phone: p ? pretty(g.phone) : g.phone, status: "pending" });
    }
    const take = fresh.slice(0, room());
    if (!take.length) return void toast.error(`Nothing new to add${dup ? `: ${dup} duplicate number${dup === 1 ? "" : "s"}` : ""}${rows.length >= MAX_RECIPIENTS ? `. The list is full (${MAX_RECIPIENTS}).` : "."}`);
    onChange((cur) => [...cur, ...take]);
    const notes = [dup && `${dup} duplicate${dup === 1 ? "" : "s"} removed`, invalid && `${invalid} with an invalid number (fix or delete)`, fresh.length > take.length && `capped at ${MAX_RECIPIENTS}`].filter(Boolean).join(", ");
    toast(`${source}Added ${take.length} recipient${take.length === 1 ? "" : "s"}${notes ? ` (${notes})` : ""}.`);
  }
  async function importCsv(file: File | undefined) {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) return void toast.error("That file is over 3 MB. Split the list into smaller CSV files.");
    if (!/\.(csv|tsv|txt)$/i.test(file.name)) return void toast.error("Upload a .csv file (in Excel: File > Save As > CSV).");
    const res = guestsFromCsv(await file.text(), []);
    if (!res.added) return void toast.error(`No recipients found${res.invalid ? `: ${res.invalid} row${res.invalid === 1 ? "" : "s"} without a valid number` : ""}.`);
    addMany(res.guests, `${file.name}: `);
  }
  function importPaste() {
    const g: Guest[] = parseGuests(paste);
    if (g.length) addMany(g, "");
    setPaste(""); setShowPaste(false);
  }
  function downloadSample() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([SAMPLE_CAMPAIGN_CSV], { type: "text/csv;charset=utf-8" }));
    a.download = "campaign-recipients-sample.csv"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const sendDisabled = (r: CampaignRow) => busy || !canSend || !indianMobile(r.phone) || r.status === "sent";
  const actions = (r: CampaignRow, i: number, mobile = false) => {
    const who = r.name || `recipient ${i + 1}`;
    return (
      <>
        <button type="button" onClick={() => onPreview(r)} title="Show this recipient's poster in the live preview" aria-label={`Preview poster for ${who}`} aria-pressed={previewId === r.id} className={cn("rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-white/10", mobile && "border border-slate-300 p-2.5 dark:border-slate-600", previewId === r.id ? "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200" : "text-slate-700 dark:text-slate-200")}><Eye className="h-4 w-4" /></button>
        <button type="button" onClick={() => onSend(r)} disabled={sendDisabled(r)} title={!canSend ? "Upload the poster first" : r.status === "sent" ? "Already sent" : "Send just this recipient now"} aria-label={`Send to ${who}`} className={cn("inline-flex items-center gap-1 rounded-md bg-[#25D366] px-2.5 py-1.5 text-xs font-bold text-[#06371a] hover:brightness-95 disabled:opacity-40", mobile && "min-h-10 flex-1 justify-center text-sm")}>{r.status === "generating" || r.status === "sending" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}Send</button>
        <button type="button" onClick={() => onChange((cur) => cur.filter((x) => x.id !== r.id))} disabled={r.status === "generating" || r.status === "sending"} aria-label={`Delete ${who}`} className={cn("rounded-md p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-40 dark:text-red-300 dark:hover:bg-red-500/10", mobile && "border border-red-200 p-2.5 dark:border-red-500/30")}><Trash2 className="h-4 w-4" /></button>
      </>
    );
  };
  const diagRows = (d: SendDiag) => ([["HTTP status", d.httpStatus], ["Error code", d.code], ["Subcode", d.subcode], ["Title", d.title], ["Message", d.message], ["Details", d.details], ["fbtrace_id", d.fbtraceId], ["Response", d.raw]] as const).filter(([, v]) => v !== undefined && v !== "");
  const pill = (r: CampaignRow) => { const v = viewStatus(r); const rows2 = r.diag ? diagRows(r.diag) : []; return <><span className={cn("inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap", TONE[v])}>{LABEL[v]}</span>{r.error && <p className="mt-0.5 max-w-[18rem] text-[11px] break-words text-red-700 dark:text-red-300">{r.error}</p>}{rows2.length > 1 && <details className="mt-0.5 max-w-[18rem] text-[11px] text-slate-700 dark:text-slate-200"><summary className="cursor-pointer font-semibold">Error details</summary><dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5">{rows2.map(([k, val]) => <div key={k} className="contents"><dt className="font-semibold">{k}</dt><dd className="break-words">{String(val)}</dd></div>)}</dl></details>}</>; };
  const edit = (r: CampaignRow, i: number) => ({
    name: <Input aria-label={`Recipient ${i + 1} name`} className="py-1.5" value={r.name} maxLength={80} onChange={(e) => patch(r.id, { name: e.target.value })} />,
    place: <Input aria-label={`Recipient ${i + 1} place`} className="py-1.5" value={r.place} maxLength={80} onChange={(e) => patch(r.id, { place: e.target.value })} />,
    phone: <Input aria-label={`Recipient ${i + 1} WhatsApp number`} inputMode="tel" className={cn("py-1.5", r.phone.trim() !== "" && !indianMobile(r.phone) && "border-red-500")} value={r.phone} placeholder="98470 12345" aria-invalid={(r.phone.trim() !== "" && !indianMobile(r.phone)) || undefined}
      onChange={(e) => patch(r.id, { phone: e.target.value, status: "pending", error: undefined })} onBlur={() => { if (indianMobile(r.phone)) patch(r.id, { phone: pretty(r.phone) }); }} />,
  });

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => onChange((cur) => (cur.length >= MAX_RECIPIENTS ? cur : [...cur, { id: newId(), name: "", place: "", phone: "", status: "pending" }]))} disabled={rows.length >= MAX_RECIPIENTS} className="inline-flex items-center gap-1.5 rounded-lg bg-[#0A0B0D] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#17181C] disabled:opacity-50 dark:bg-[#D12014] dark:hover:bg-[#E83E32]"><Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add recipient</button>
        <button type="button" onClick={() => fileRef.current?.click()} className={btn}><FileUp className="h-3.5 w-3.5" aria-hidden="true" /> Bulk upload CSV</button>
        <button type="button" onClick={downloadSample} className={btn}><Download className="h-3.5 w-3.5" aria-hidden="true" /> Download sample CSV</button>
        <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" aria-label="Upload a CSV recipient list" onChange={(e) => { void importCsv(e.target.files?.[0]); e.target.value = ""; }} />
        <button type="button" onClick={() => setShowPaste((s) => !s)} aria-expanded={showPaste} className={btn}><Upload className="h-3.5 w-3.5" aria-hidden="true" /> Paste / import many</button>
        {rows.length > 0 && <button type="button" disabled={busy} onClick={async () => { if (await popup.confirm({ title: "Remove every recipient?", message: `This clears all ${rows.length} recipient${rows.length === 1 ? "" : "s"} from the list. Messages already sent are not affected.`, confirmLabel: "Clear all", tone: "danger" })) onChange([]); }} className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-500/30 dark:text-red-300 dark:hover:bg-red-500/10"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Clear all</button>}
      </div>
      {showPaste && (
        <div className="mb-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
          <label htmlFor="paste-recipients" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">One recipient per line: Name, Place, WhatsApp number (copy straight from Excel / Google Sheets). A line with only a number works too.</label>
          <Textarea id="paste-recipients" rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Suresh Kumar, Thrissur, 98470 12345\nMary Joseph, Kottayam, 9946012345\n+91 94470 55555"} />
          <button type="button" onClick={importPaste} disabled={!paste.trim()} className="mt-2 rounded-lg bg-[#D12014] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#A91400] disabled:opacity-50">Add these recipients</button>
        </div>
      )}
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">No recipients yet. Add rows, upload a CSV or paste your list. Indian numbers are formatted as +91 and duplicates are removed.</p>
      ) : (
        <>
          <ul className="space-y-3 sm:hidden">
            {shown.map((r, i) => { const e = edit(r, i); return (
              <li key={r.id} className="rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                <div className="mb-2 flex items-center justify-between gap-2"><span className="text-xs font-bold text-slate-500 dark:text-slate-300">Recipient {i + 1}</span><span>{pill(r)}</span></div>
                <div className="space-y-2">{e.name}{e.place}{e.phone}</div>
                <div className="mt-3 flex items-center gap-2">{actions(r, i, true)}</div>
              </li>); })}
          </ul>
          <div className="relative hidden overflow-x-auto rounded-lg border border-slate-200 sm:block dark:border-slate-700">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold tracking-wide text-slate-600 uppercase dark:bg-white/5 dark:text-slate-300">
                <tr><th className="px-2 py-2">#</th><th className="px-2 py-2">Recipient name</th><th className="px-2 py-2">Place / subtitle <span className="font-normal normal-case">(optional)</span></th><th className="px-2 py-2">WhatsApp number</th><th className="px-2 py-2">Status</th><th className="px-2 py-2 text-right">Actions</th></tr>
              </thead>
              <tbody>
                {shown.map((r, i) => { const e = edit(r, i); return (
                  <tr key={r.id} className={cn("border-t border-slate-200 dark:border-slate-700", previewId === r.id && "bg-sky-50/70 dark:bg-sky-500/10")}>
                    <td className="px-2 py-1.5 text-xs text-slate-500 dark:text-slate-300">{i + 1}</td>
                    <td className="px-1 py-1">{e.name}</td><td className="px-1 py-1">{e.place}</td><td className="px-1 py-1">{e.phone}</td>
                    <td className="px-2 py-1.5">{pill(r)}</td>
                    <td className="px-2 py-1.5"><div className="flex items-center justify-end gap-1">{actions(r, i)}</div></td>
                  </tr>); })}
              </tbody>
            </table>
          </div>
          {rows.length > shown.length && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200">
              <span>Showing {shown.length} of {rows.length} recipients. All {rows.length} are included when you send.</span>
              <span className="flex gap-2">
                <button type="button" onClick={() => setLimit((n) => n + 100)} className="rounded-md border border-slate-300 px-3 py-1 font-bold hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800">Show 100 more</button>
                <button type="button" onClick={() => setLimit(rows.length)} className="rounded-md border border-slate-300 px-3 py-1 font-bold hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800">Show all</button>
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
