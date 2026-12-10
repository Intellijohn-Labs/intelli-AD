"use client";

import { CheckCheck, Maximize2, Download, ImagePlus, Loader2, Play, RotateCcw, Send, Square, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { type SendDiag, CAMPAIGN_ACCEPT, CAMPAIGN_MEDIA, csvCell, DEFAULT_CAMPAIGN_TEMPLATE, DEFAULT_DESIGN, MAX_CAMPAIGN_BYTES, needsRender, LOGO_MAX_BYTES, type LayerPatch, type PosterDesign } from "@/lib/campaign";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { createClient } from "@/lib/supabase/client";
import { CampaignRecipients, viewStatus, type CampaignRow } from "./campaign-recipients";
import { PosterStudio } from "./poster-studio";
import { LayerControls, PosterStage, type LayerKind, type LogoControl } from "./poster-designer";

const card = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-700 dark:bg-slate-900";
const lbl = "mb-1 block text-sm font-semibold text-slate-800 dark:text-slate-100";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Safe pacing: 3 - 6 s (randomised) between messages so WhatsApp doesn't see a burst. */
const pace = () => 3000 + Math.random() * 3000;
export function CampaignSender() {
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [mediaPath, setMediaPath] = useState(""); // uploaded path, kept while the same file is selected
  const [template, setTemplate] = useState(DEFAULT_CAMPAIGN_TEMPLATE);
  const [design, setDesign] = useState<PosterDesign>(DEFAULT_DESIGN);
  const [sel, setSel] = useState<LayerKind>("to");
  const [editorOpen, setEditorOpen] = useState(false);
  const [logoUrl, setLogoUrl] = useState(""); // local preview of the uploaded logo
  const [logoBusy, setLogoBusy] = useState(false);
  const [dims, setDims] = useState({ w: 1080, h: 1080 });
  const [bodyVar, setBodyVar] = useState(false);
  const [caption, setCaption] = useState("Hi {name}, check out our latest offer!");
  const [rows, setRows] = useState<CampaignRow[]>([]);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const stop = useRef(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  useEffect(() => {
    if (!running) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [running]);

  const counts = useMemo(() => {
    const c = { ready: 0, sent: 0, failed: 0, active: 0, invalid: 0 };
    rows.forEach((r) => { const v = viewStatus(r); if (v === "ready") c.ready++; else if (v === "sent") c.sent++; else if (v === "failed") c.failed++; else if (v === "invalid") c.invalid++; else c.active++; });
    return c;
  }, [rows]);
  const [sampleInput, setSampleInput] = useState("Your Guest Name");
  // The preview shows the recipient picked with the eye icon, else the first one with a name; only with no named rows does the editable sample name apply.
  const shownRow = rows.find((r) => r.id === previewId) ?? rows.find((r) => r.name.trim());
  const listName = shownRow?.name.trim() ?? "";
  const sample = listName || sampleInput.trim() || "Your Guest Name";
  const samplePlace = listName ? shownRow?.place.trim() ?? "" : "";
  const setLayer = (k: LayerKind, p: LayerPatch) => setDesign((d) => ({ ...d, [k]: { ...d[k], ...p } }) as PosterDesign);
  async function onLogoFile(f: File) {
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) return void toast.error("Use a PNG, JPG or WebP logo.");
    if (f.size > LOGO_MAX_BYTES) return void toast.error("Logos can be up to 2 MB.");
    setLogoBusy(true);
    const url = URL.createObjectURL(f);
    try {
      const aspect = await new Promise<number>((res, rej) => { const im = new Image(); im.onload = () => res((im.naturalWidth || 1) / (im.naturalHeight || 1)); im.onerror = () => rej(new Error("That image couldn't be read.")); im.src = url; });
      const r = await fetch("/api/admin/campaigns/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contentType: f.type, size: f.size, purpose: "logo" }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Couldn't prepare the upload.");
      const sb = createClient();
      if (!sb) throw new Error("Supabase isn't configured.");
      const up = await sb.storage.from(TEMPLATE_BUCKET).uploadToSignedUrl(j.path, j.token, f, { contentType: f.type });
      if (up.error) throw new Error("Logo upload failed. Check your connection and try again.");
      setLogoUrl((old) => { if (old) URL.revokeObjectURL(old); return url; });
      setDesign((d) => ({ ...d, logo: { ...d.logo, path: j.path as string, aspect, enabled: true } }));
      setSel("logo");
    } catch (e) { URL.revokeObjectURL(url); toast.error(e instanceof Error ? e.message : "Logo upload failed."); }
    finally { setLogoBusy(false); }
  }
  function onLogoRemove() {
    setLogoUrl((old) => { if (old) URL.revokeObjectURL(old); return ""; });
    setDesign((d) => ({ ...d, logo: { ...d.logo, path: "", enabled: false } }));
    setSel((k) => (k === "logo" ? "to" : k));
  }
  const logo: LogoControl = { url: logoUrl, busy: logoBusy, onFile: (f) => void onLogoFile(f), onRemove: onLogoRemove };
  const patch = (id: string, p: Partial<CampaignRow>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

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

  /** Checks the page is ready to send and uploads the poster (once). Returns its storage path, or null after showing why not. */
  async function prepare(): Promise<string | null> {
    if (!file) { toast.error("Upload the poster image first."); return null; }
    if (!/^[a-z0-9_]{1,100}$/.test(template.trim())) { toast.error("Template names use lowercase letters, digits and underscores."); return null; }
    if (bodyVar && !caption.trim()) { toast.error("Write the caption for body variable {{1}}, or switch that option off."); return null; }
    try { return await ensureUpload(); } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed."); return null; }
  }
  const post = async (payload: Record<string, unknown>) => {
    const res = await fetch("/api/admin/campaigns/dispatch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const j = await res.json().catch(() => ({}));
    return { ok: res.ok && j.ok !== false, status: res.status, error: String(j.error ?? `HTTP ${res.status}`), diag: ((j.diag as SendDiag | undefined) ?? { httpStatus: res.status, message: String(j.error ?? `HTTP ${res.status}`) }), path: j.path as string | undefined };
  };
  /** One recipient: Generating… (draws their name / footer on the poster) then Sending… (the template message). Returns false on an error that affects every message. */
  async function sendOne(r: CampaignRow, path: string): Promise<boolean> {
    const base = { phone: r.phone, name: r.name.trim(), place: r.place.trim(), templateName: template.trim(), ...(bodyVar ? { caption } : {}) };
    const fail = (error: string, status: number, diag?: SendDiag) => { patch(r.id, { status: "failed", error, diag, at: new Date().toISOString() }); return ![401, 403, 503].includes(status); };
    try {
      let use = path;
      if (needsRender(design, r.name, r.place)) {
        patch(r.id, { status: "generating", error: undefined, diag: undefined });
        const g = await post({ ...base, step: "render", mediaPath: path, design: { ...design, width: dims.w, height: dims.h } });
        if (!g.ok || !g.path) return fail(g.error, g.status, g.diag);
        use = g.path;
      }
      patch(r.id, { status: "sending", error: undefined, diag: undefined });
      const d = await post({ ...base, step: "send", mediaPath: use });
      if (!d.ok) return fail(d.error, d.status, d.diag);
      patch(r.id, { status: "sent", error: undefined, diag: undefined, at: new Date().toISOString() });
      return true;
    } catch {
      return fail("Network error: the request didn't reach the server", 0, { title: "Network error", message: "The request didn't reach the server" });
    }
  }
  /** Sends the given rows one after another (3 to 6 s apart); a single row goes out immediately. */
  async function sendRows(list: CampaignRow[]) {
    if (running || !list.length) return;
    setRunning(true); stop.current = false; setNote("");
    const path = await prepare();
    if (!path) return void setRunning(false);
    let first = true, refused = false;
    for (const r of list) {
      if (stop.current) break;
      if (!first) await sleep(pace());
      first = false;
      if (stop.current) break;
      if (!(await sendOne(r, path))) { stop.current = true; refused = true; setNote("Stopped: the request was refused (check you are signed in as admin and Waau is configured). Remaining recipients are unchanged."); }
    }
    setRunning(false);
    if (stop.current && !refused) setNote("Stopped. Unsent recipients are still Ready; press Send All to continue.");
  }
  const sendAll = () => void sendRows(rows.filter((r) => viewStatus(r) === "ready"));
  function retryFailed() {
    const list = rows.filter((r) => r.status === "failed");
    setRows((rs) => rs.map((r) => (r.status === "failed" ? { ...r, status: "pending", error: undefined } : r)));
    void sendRows(list);
  }
  function downloadReport() {
    const head = "Name,Place,Phone,Status,Error,HTTP status,Error code,Error title,Error message,Error details,fbtrace_id,Time";
    const body = rows.map((r) => [csvCell(r.name), csvCell(r.place), csvCell(r.phone), viewStatus(r), csvCell(r.error ?? ""), r.diag?.httpStatus ?? "", csvCell(String(r.diag?.code ?? "")), csvCell(r.diag?.title ?? ""), csvCell(r.diag?.message ?? ""), csvCell(r.diag?.details ?? ""), csvCell(r.diag?.fbtraceId ?? ""), r.at ?? ""].join(","));
    const url = URL.createObjectURL(new Blob([[head, ...body].join("\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `whatsapp-campaign-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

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
            <LayerControls design={design} sel={sel} onSelect={setSel} onChange={setLayer} sample={sample} sampleRaw={sampleInput} sampleFromList={!!listName} onSampleChange={setSampleInput} logo={logo} />
            <div className="mt-4 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white"><input type="checkbox" checked={bodyVar} onChange={(e) => setBodyVar(e.target.checked)} className="h-4 w-4" />Send caption as body variable {"{{1}}"}</label>
              <p className="mt-1 text-xs text-slate-500">Off by default: <code>adtest</code> has no body variable. Turn on only for a template that has {"{{1}}"} in its body.</p>
              {bodyVar && <div className="mt-2"><label htmlFor="c-caption" className={lbl}>Caption (use {"{name}"} for each person&apos;s name)</label><Textarea id="c-caption" rows={3} maxLength={1000} value={caption} onChange={(e) => setCaption(e.target.value)} /></div>}
            </div>
          </section>

          <section className={card} aria-labelledby="c-rec">
            <h2 id="c-rec" className="mb-3 text-lg font-bold text-slate-900 dark:text-white">2. Add recipients</h2>
            <CampaignRecipients rows={rows} onChange={setRows} busy={running} canSend={!!file} onSend={(r) => void sendRows([r])} onPreview={(r) => setPreviewId((cur) => (cur === r.id ? null : r.id))} previewId={previewId} />
            <p className="mt-3 text-xs text-slate-500">Indian numbers are formatted as +91, duplicates are removed, and rows with a bad number are flagged until you fix them. No wallet is charged for campaign messages.</p>
          </section>

          <section className={card} aria-labelledby="c-track">
            <h2 id="c-track" className="text-lg font-bold text-slate-900 dark:text-white">3. Send &amp; track</h2>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!running ? <Button onClick={sendAll} disabled={counts.ready === 0}><Play className="h-4 w-4" aria-hidden="true" />Send All ({counts.ready} ready)</Button>
                : <Button variant="secondary" onClick={() => { stop.current = true; }}><Square className="h-4 w-4" aria-hidden="true" />Stop after this message</Button>}
              {running && <Loader2 className="h-4 w-4 animate-spin text-slate-500" aria-label="Sending" />}
              <Button variant="secondary" onClick={retryFailed} disabled={running || counts.failed === 0}><RotateCcw className="h-4 w-4" aria-hidden="true" />Retry Failed ({counts.failed})</Button>
              <Button variant="secondary" onClick={downloadReport} disabled={rows.length === 0}><Download className="h-4 w-4" aria-hidden="true" />Download CSV Report</Button>
            </div>
            <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-300" aria-live="polite">{rows.length} recipient{rows.length === 1 ? "" : "s"} · Ready {counts.ready} · In progress {counts.active} · Sent {counts.sent} · Failed {counts.failed}{counts.invalid ? ` · Invalid number ${counts.invalid}` : ""}</p>
            {note && <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300" aria-live="polite">{note}</p>}
            <p className="mt-1 text-xs text-slate-500">Messages go out one at a time with a 3 to 6 second pause. Keep this tab open while sending. Each row also has its own Send button for a single test.</p>
          </section>
        </div>

        <aside className="lg:sticky lg:top-20 lg:self-start" aria-label="WhatsApp message preview">
          <div className={card}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold tracking-wide text-slate-500 uppercase">Live preview</h2>
              <button type="button" onClick={() => setEditorOpen(true)} disabled={!preview} title={preview ? "Open the poster at a large size" : "Upload a poster first"} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-bold text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-slate-800"><Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />Enlarge &amp; Edit</button>
            </div>
            <div className="mt-3 rounded-2xl bg-[#E5DDD5] p-3 dark:bg-[#0B141A]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <div className="ml-auto max-w-[92%] rounded-xl rounded-tr-sm bg-[#D9FDD3] p-1.5 text-[#111B21] shadow-sm dark:bg-[#005C4B] dark:text-[#E9EDEF]">
                {preview ? (
                  <PosterStage src={preview} design={design} sel={sel} onSelect={setSel} onChange={setLayer} sample={sample} samplePlace={samplePlace} onExpand={() => setEditorOpen(true)} logoSrc={logoUrl} />
                ) : <div className="flex h-40 items-center justify-center rounded-lg bg-black/10 text-xs opacity-70">Poster image (header)</div>}
                <p className="px-1.5 pt-1.5 pb-0.5 text-[12px] leading-snug opacity-80">Template: <b>{template || DEFAULT_CAMPAIGN_TEMPLATE}</b> (image header). The approved template text appears here when delivered.</p>
                {bodyVar && caption.trim() && <p className="px-1.5 pb-0.5 text-[13px] leading-snug break-words whitespace-pre-wrap">{caption.replace(/\{name\}/gi, sample).replace(/\{place\}/gi, samplePlace)}</p>}
                <p className="px-1.5 pb-0.5 text-right text-[10px] opacity-60">now <CheckCheck className="inline h-3 w-3 text-sky-500" aria-hidden="true" /></p>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">Drag a layer on the poster to place it. Previewing {listName ? <b>{sample}{samplePlace ? `, ${samplePlace}` : ""}</b> : <>the sample name “{sample}”</>}; use the eye icon on a row to preview that recipient.</p>
          </div>
        </aside>
      </div>
      <PosterStudio open={editorOpen && !!preview} onClose={() => setEditorOpen(false)} src={preview} aspect={dims.w / dims.h} design={design} onChange={setLayer} onReplace={setDesign} sel={sel} onSelect={setSel} sample={sample} sampleRaw={sampleInput} samplePlace={samplePlace} sampleFromList={!!listName} onSampleChange={setSampleInput} logo={logo} />
    </div>
  );
}
