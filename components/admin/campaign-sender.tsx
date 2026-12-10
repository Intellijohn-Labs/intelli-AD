"use client";

import { CheckCheck, Download, FileUp, ImagePlus, Loader2, Play, RotateCcw, Send, Square, Trash2, UserPlus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { CAMPAIGN_ACCEPT, CAMPAIGN_MEDIA, csvCell, DEFAULT_CAMPAIGN_TEMPLATE, DEFAULT_DESIGN, needsRender, type PosterDesign, type PosterLayer, dedupe, indianMobile, MAX_CAMPAIGN_BYTES, MAX_RECIPIENTS, parseRecipients, type Recipient } from "@/lib/campaign";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { createClient } from "@/lib/supabase/client";
import { LayerControls, PosterStage, type LayerKind } from "./poster-designer";

type Status = "queued" | "sending" | "sent" | "failed";
interface Row extends Recipient { id: number; status: Status; error?: string; at?: string }

const card = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-700 dark:bg-slate-900";
const lbl = "mb-1 block text-sm font-semibold text-slate-800 dark:text-slate-100";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Safe pacing: 3 - 6 s (randomised) between messages so WhatsApp doesn't see a burst. */
const pace = () => 3000 + Math.random() * 3000;
const BADGE: Record<Status, string> = {
  queued: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  sending: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200",
  sent: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200",
  failed: "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200",
};

export function CampaignSender() {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [mediaPath, setMediaPath] = useState(""); // uploaded path, kept while the same file is selected
  const [template, setTemplate] = useState(DEFAULT_CAMPAIGN_TEMPLATE);
  const [design, setDesign] = useState<PosterDesign>(DEFAULT_DESIGN);
  const [sel, setSel] = useState<LayerKind>("to");
  const [dims, setDims] = useState({ w: 1080, h: 1080 });
  const [bodyVar, setBodyVar] = useState(false);
  const [caption, setCaption] = useState("Hi {name}, check out our latest offer!");
  const [rows, setRows] = useState<Row[]>([]);
  const [paste, setPaste] = useState("");
  const [mName, setMName] = useState("");
  const [mPhone, setMPhone] = useState("");
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const stop = useRef(false);
  const nextId = useRef(1);
  const csvRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (!running) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [running]);

  const counts = useMemo(() => {
    const c = { queued: 0, sending: 0, sent: 0, failed: 0 };
    rows.forEach((r) => c[r.status]++);
    return c;
  }, [rows]);
  const sample = rows.find((r) => r.name)?.name || "Rahul";
  const setLayer = (k: LayerKind, p: Partial<PosterLayer>) => setDesign((d) => ({ ...d, [k]: { ...d[k], ...p } }));
  const patch = (id: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (CAMPAIGN_MEDIA[f.type]?.kind !== "image") return void toast.error("Use a PNG, JPG or WEBP poster.");
    if (f.size > MAX_CAMPAIGN_BYTES) return void toast.error("Files can be up to 16 MB.");
    const url = URL.createObjectURL(f);
    const probe = new Image();
    probe.onload = () => setDims({ w: probe.naturalWidth || 1080, h: probe.naturalHeight || 1080 });
    probe.src = url;
    setFile(f); setMediaPath(""); setPreview(url);
  }
  function clearFile() { setFile(null); setMediaPath(""); setPreview(""); }

  function addRecipients(list: Recipient[], invalid: string[] = [], source = "") {
    setRows((rs) => {
      const have = new Set(rs.map((r) => r.phone));
      const fresh = dedupe(list).filter((r) => !have.has(r.phone));
      const room = Math.max(0, MAX_RECIPIENTS - rs.length);
      const take = fresh.slice(0, room);
      const dup = list.length - fresh.length;
      setNote(`${source}Added ${take.length}${dup ? ` · ${dup} duplicate${dup === 1 ? "" : "s"} removed` : ""}${invalid.length ? ` · ${invalid.length} invalid skipped` : ""}${fresh.length > room ? ` · limit of ${MAX_RECIPIENTS} reached` : ""}.`);
      return [...rs, ...take.map((r) => ({ ...r, id: nextId.current++, status: "queued" as Status }))];
    });
  }
  function addPaste() {
    const { valid, invalid } = parseRecipients(paste);
    if (!valid.length) return void toast.error("No valid Indian mobile numbers found.");
    addRecipients(valid, invalid); setPaste("");
  }
  function addManual() {
    const phone = indianMobile(mPhone);
    if (!phone) return void toast.error("Enter a valid 10-digit Indian mobile number.");
    addRecipients([{ name: mName.trim().slice(0, 80), phone }]); setMName(""); setMPhone("");
  }
  async function onCsv(f: File | undefined) {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) return void toast.error("CSV files can be up to 2 MB.");
    const { valid, invalid } = parseRecipients(await f.text());
    if (!valid.length) return void toast.error("No valid Indian mobile numbers found in that file.");
    addRecipients(valid, invalid, `${f.name}: `);
  }

  /** Uploads the poster / video once per file and returns its storage path. */
  async function ensureUpload(): Promise<string> {
    if (!file) return "";
    if (mediaPath) return mediaPath;
    const r = await fetch("/api/admin/campaigns/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contentType: file.type, size: file.size }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "Couldn't prepare the upload.");
    const sb = createClient();
    if (!sb) throw new Error("Supabase isn't configured.");
    const up = await sb.storage.from(TEMPLATE_BUCKET).uploadToSignedUrl(j.path, j.token, file, { contentType: file.type });
    if (up.error) throw new Error("Upload failed. Check your connection and try again.");
    setMediaPath(j.path);
    return j.path as string;
  }

  async function run() {
    if (running) return;
    if (!file) return void toast.error("Upload the poster image first.");
    if (!/^[a-z0-9_]{1,100}$/.test(template.trim())) return void toast.error("Template names use lowercase letters, digits and underscores.");
    if (bodyVar && !caption.trim()) return void toast.error("Write the caption for body variable {{1}}, or switch that option off.");
    if (!rows.some((r) => r.status === "queued")) return void toast.error("No queued recipients.");
    setRunning(true); stop.current = false; setNote("");
    let path = "";
    try { path = await ensureUpload(); } catch (e) { setRunning(false); return void toast.error(e instanceof Error ? e.message : "Upload failed."); }
    // Snapshot of the queue at start; statuses update live as each message goes out.
    const queue = rows.filter((r) => r.status === "queued");
    let first = true, refused = false;
    for (const r of queue) {
      if (stop.current) break;
      if (!first) await sleep(pace());
      first = false;
      if (stop.current) break;
      patch(r.id, { status: "sending", error: undefined });
      try {
        const res = await fetch("/api/admin/campaigns/dispatch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone: r.phone, name: r.name, mediaPath: path, templateName: template.trim(), ...(needsRender(design, r.name) ? { design: { ...design, width: dims.w, height: dims.h } } : {}), ...(bodyVar ? { caption } : {}) }) });
        const j = await res.json().catch(() => ({}));
        if (res.ok && j.ok) patch(r.id, { status: "sent", at: new Date().toISOString() });
        else {
          patch(r.id, { status: "failed", error: String(j.error ?? `HTTP ${res.status}`), at: new Date().toISOString() });
          // Auth or configuration problems affect every message: stop instead of failing the whole list.
          if ([401, 403, 503].includes(res.status)) { stop.current = true; refused = true; setNote(`Stopped: ${j.error ?? "request refused"}. Remaining recipients stay queued.`); }
        }
      } catch {
        patch(r.id, { status: "failed", error: "Network error", at: new Date().toISOString() });
      }
    }
    setRunning(false);
    if (stop.current && !refused) setNote("Stopped. Remaining recipients stay queued; press Start to continue.");
  }

  function retryFailed() { setRows((rs) => rs.map((r) => (r.status === "failed" ? { ...r, status: "queued", error: undefined } : r))); setNote("Failed recipients re-queued. Press Start to send them."); }
  function downloadReport() {
    const head = "Name,Phone,Status,Error,Time";
    const body = rows.map((r) => [csvCell(r.name), csvCell(`+${r.phone}`), r.status, csvCell(r.error ?? ""), r.at ?? ""].join(","));
    const url = URL.createObjectURL(new Blob([[head, ...body].join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `whatsapp-campaign-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const queuedCount = counts.queued;

  return (
    <div>
      <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-[-0.03em] text-slate-900 dark:text-white"><Send className="h-6 w-6" aria-hidden="true" /> WhatsApp Campaigns</h1>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Send your poster to a list of numbers as the image header of an approved WhatsApp template (Waau Meta Cloud API). Internal admin tool: no wallet is charged. Messages go out one by one with a 3 to 6 second pause. Keep this tab open while sending.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <section className={card} aria-labelledby="c-media">
            <h2 id="c-media" className="text-lg font-bold text-slate-900 dark:text-white">1. Poster image and template</h2>
            <div className="mt-3">
              {file ? (
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                  {/* eslint-disable-next-line @next/next/no-img-element */}<img src={preview} alt="" className="h-16 w-16 rounded object-cover" />
                  <div className="min-w-0 flex-1 text-sm"><p className="truncate font-semibold text-slate-900 dark:text-white">{file.name}</p><p className="text-xs text-slate-500">{(file.size / 1048576).toFixed(1)} MB · Image</p></div>
                  <button type="button" onClick={clearFile} disabled={running} aria-label="Remove file" className="rounded-md p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
                </div>
              ) : (
                <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 p-4 text-center text-sm font-semibold text-slate-700 hover:border-[#D12014] dark:border-slate-600 dark:text-slate-200">
                  <ImagePlus className="h-6 w-6" aria-hidden="true" />Upload the poster image (PNG, JPG or WEBP), up to 16 MB
                  <input type="file" accept={CAMPAIGN_ACCEPT} className="sr-only" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              )}
            </div>
            <div className="mt-4">
              <label htmlFor="c-template" className={lbl}>WhatsApp template</label>
              <Input id="c-template" maxLength={100} value={template} onChange={(e) => setTemplate(e.target.value.toLowerCase())} disabled={running} autoCapitalize="none" spellCheck={false} />
              <p className="mt-1 text-xs text-slate-500">Defaults to <code>{DEFAULT_CAMPAIGN_TEMPLATE}</code>: the approved Meta template with an image header. The poster is sent as that header. Meta templates carry their own text, so there is no caption or {"{name}"} here. Change this only to use another approved image-header template.</p>
            </div>
            <LayerControls design={design} sel={sel} onSelect={setSel} onChange={setLayer} />
            <div className="mt-4 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><input type="checkbox" checked={bodyVar} onChange={(e) => setBodyVar(e.target.checked)} className="h-4 w-4" />Send caption as body variable {"{{1}}"}</label>
              <p className="mt-1 text-xs text-slate-500">Off by default: <code>adtest</code> has no body variable. Turn on only for a template that has {"{{1}}"} in its body.</p>
              {bodyVar && <div className="mt-2"><label htmlFor="c-caption" className={lbl}>Caption (use {"{name}"} for each person&apos;s name)</label><Textarea id="c-caption" rows={3} maxLength={1000} value={caption} onChange={(e) => setCaption(e.target.value)} /></div>}
            </div>
          </section>

          <section className={card} aria-labelledby="c-rec">
            <h2 id="c-rec" className="text-lg font-bold text-slate-900 dark:text-white">2. Recipients</h2>
            <label htmlFor="c-paste" className={`${lbl} mt-3`}>Bulk paste: “Name, Phone” per line, or just phone numbers</label>
            <Textarea id="c-paste" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"Anil, 98765 43210\n+91 91234 56789\nMeera 9876501234"} />
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" onClick={addPaste} disabled={!paste.trim() || running}>Add pasted numbers</Button>
              <Button size="sm" variant="secondary" onClick={() => csvRef.current?.click()} disabled={running}><FileUp className="h-4 w-4" aria-hidden="true" />Upload CSV</Button>
              <input ref={csvRef} type="file" accept=".csv,text/csv,text/plain" className="sr-only" onChange={(e) => { void onCsv(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input aria-label="Name (optional)" placeholder="Name (optional)" maxLength={80} value={mName} onChange={(e) => setMName(e.target.value)} />
              <Input aria-label="Mobile number" placeholder="Mobile number" inputMode="tel" maxLength={20} value={mPhone} onChange={(e) => setMPhone(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addManual(); }} />
              <Button variant="secondary" onClick={addManual} disabled={running}><UserPlus className="h-4 w-4" aria-hidden="true" />Add</Button>
            </div>
            <p className="mt-3 text-xs text-slate-500" aria-live="polite">Indian numbers are formatted as +91; duplicates and invalid numbers are dropped. Up to {MAX_RECIPIENTS} recipients.{note && <> <span className="font-semibold text-slate-700 dark:text-slate-200">{note}</span></>}</p>
          </section>

          <section className={card} aria-labelledby="c-track">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="c-track" className="mr-auto text-lg font-bold text-slate-900 dark:text-white">3. Send &amp; track · {rows.length} valid recipient{rows.length === 1 ? "" : "s"}</h2>
              {!running ? <Button onClick={() => void run()} disabled={queuedCount === 0}><Play className="h-4 w-4" aria-hidden="true" />Start ({queuedCount})</Button>
                : <Button variant="secondary" onClick={() => { stop.current = true; }}><Square className="h-4 w-4" aria-hidden="true" />Stop after this message</Button>}
              <Button variant="secondary" onClick={retryFailed} disabled={running || counts.failed === 0}><RotateCcw className="h-4 w-4" aria-hidden="true" />Retry Failed ({counts.failed})</Button>
              <Button variant="secondary" onClick={downloadReport} disabled={rows.length === 0}><Download className="h-4 w-4" aria-hidden="true" />CSV report</Button>
              <Button variant="ghost" onClick={() => { setRows([]); setNote(""); }} disabled={running || rows.length === 0}><Trash2 className="h-4 w-4" aria-hidden="true" />Clear</Button>
            </div>
            <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300" aria-live="polite">Queued {counts.queued} · Sending {counts.sending} · Sent {counts.sent} · Failed {counts.failed}</p>
            {rows.length === 0 ? <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300">No recipients yet. Paste numbers, upload a CSV or add one above.</p> : (
              <div className="mt-3 max-h-[28rem] overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-xs text-slate-600 uppercase dark:bg-slate-800 dark:text-slate-300"><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Phone</th><th className="px-3 py-2">Status</th><th className="w-10 px-3 py-2"><span className="sr-only">Remove</span></th></tr></thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rows.map((r) => (
                      <tr key={r.id} className="text-slate-900 dark:text-slate-100">
                        <td className="max-w-[10rem] truncate px-3 py-2">{r.name || <span className="text-slate-400">—</span>}</td>
                        <td className="px-3 py-2 whitespace-nowrap">+{r.phone.slice(0, 2)} {r.phone.slice(2, 7)} {r.phone.slice(7)}</td>
                        <td className="px-3 py-2"><span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold capitalize ${BADGE[r.status]}`}>{r.status === "sending" && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}{r.status === "sent" && <CheckCheck className="h-3 w-3" aria-hidden="true" />}{r.status}</span>{r.error && <p className="mt-0.5 max-w-[16rem] text-xs break-words text-red-700 dark:text-red-300">{r.error}</p>}</td>
                        <td className="px-3 py-2"><button type="button" disabled={running && r.status !== "sent" && r.status !== "failed"} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} aria-label={`Remove ${r.phone}`} className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-red-700 disabled:opacity-40 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start" aria-label="WhatsApp message preview">
          <div className={card}>
            <h2 className="text-sm font-bold tracking-wide text-slate-500 uppercase">Live preview</h2>
            <div className="mt-3 rounded-2xl bg-[#E5DDD5] p-3 dark:bg-[#0B141A]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <div className="ml-auto max-w-[92%] rounded-xl rounded-tr-sm bg-[#D9FDD3] p-1.5 text-[#111B21] shadow-sm dark:bg-[#005C4B] dark:text-[#E9EDEF]">
                {preview ? (
                  <PosterStage src={preview} design={design} sel={sel} onSelect={setSel} onChange={setLayer} sample={sample} />
                ) : <div className="flex h-40 items-center justify-center rounded-lg bg-black/10 text-xs opacity-70">Poster image (header)</div>}
                <p className="px-1.5 pt-1.5 pb-0.5 text-[12px] leading-snug opacity-80">Template: <b>{template || DEFAULT_CAMPAIGN_TEMPLATE}</b> (image header). The approved template text appears here when delivered.</p>
                {bodyVar && caption.trim() && <p className="px-1.5 pb-0.5 text-[13px] leading-snug break-words whitespace-pre-wrap">{caption.replace(/\{name\}/gi, sample)}</p>}
                <p className="px-1.5 pb-0.5 text-right text-[10px] opacity-60">now <CheckCheck className="inline h-3 w-3 text-sky-500" aria-hidden="true" /></p>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Drag the name label on the poster to place it. Sample name “{sample}”: only recipients with a name get it printed.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}
