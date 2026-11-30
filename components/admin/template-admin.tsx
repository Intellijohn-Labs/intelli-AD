"use client";

import { AlertTriangle, ArchiveRestore, Loader2, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePopup, useToast } from "@/components/ui/toast";
import { TEMPLATE_CATEGORIES, type CustomTemplate } from "@/lib/custom-templates";
import { isPseudoTemplate, sampleFor, TEMPLATES as ALL_TEMPLATES, type WeddingTemplate } from "@/lib/wedding";
import { renderWeddingCard } from "@/lib/wedding-render";
import { cn } from "@/lib/utils";
import { useSwr } from "@/lib/swr-lite";

/** The upload forms are heavy and below the fold: loaded on demand, after the library is on screen. */
const CompanyUploads = dynamic(() => import("./company-templates").then((m) => m.CompanyUploads), { ssr: false, loading: () => <div className="h-40 animate-pulse rounded-xl bg-slate-200/60 dark:bg-white/5" aria-hidden="true" /> });
const PAGE = 24; // cards rendered at a time

/** Built-in designs only: pseudo entries ("Your own card", "Greeting video") are upload slots, not templates. */
const BUILT_IN = ALL_TEMPLATES.filter((t) => !isPseudoTemplate(t.id));
const CAT_LABEL: Record<string, string> = { wedding: "Wedding", birthday: "Birthday", housewarming: "Housewarming", baby: "Baby & Kids", events: "Events", inauguration: "Inauguration", festival: "Festival", custom: "Custom" };
type Access = { premium: boolean | null; unlockPaise: number | null };
type Flags = { enabled: boolean; deleted: boolean };
type Status = "all" | "active" | "hidden" | "removed";

/** One card in the unified library: a built-in design or an uploaded one. */
interface Item { key: string; source: "builtin" | "custom"; id: string; name: string; kind: "invitation" | "greeting"; category: string; premium: boolean; unlockPaise: number | null; status: "active" | "hidden" | "removed"; builtIn?: WeddingTemplate; custom?: CustomTemplate }

const chip = (on: boolean) => cn("min-h-9 shrink-0 rounded-full border px-3.5 text-xs font-bold whitespace-nowrap", on ? "border-[#D12014] bg-[#D12014] text-white" : "border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/5");

/**
 * /admin/templates: every template on the platform in one library (built-in designs + uploaded ones) with the same controls on each card:
 * Active / Hidden switch, Free / Premium with unlock price, and Delete (built-in = removed from the studio and restorable, uploaded = permanent).
 * Uploading new templates is below the library.
 */
export function TemplateAdmin({ initialDisabled, initialDeleted, available, initialAccess, defaultUnlockPaise }: { initialDisabled: string[]; initialDeleted: string[]; available: boolean; initialAccess: Record<string, Access>; defaultUnlockPaise: number }) {
  const toast = useToast();
  const popup = usePopup();
  const [flags, setFlags] = useState<Record<string, Flags>>(() => Object.fromEntries(BUILT_IN.map((t) => [t.id, { enabled: !initialDisabled.includes(t.id), deleted: initialDeleted.includes(t.id) }])));
  const [access, setAccess] = useState<Record<string, Access>>(initialAccess);
  // Uploaded templates: cached in memory, so coming back to this page shows them immediately and refreshes quietly.
  const { data: uploaded, reload: reloadUploaded, mutate: mutateUploaded } = useSwr<{ templates: CustomTemplate[]; error?: string }>("/api/admin/templates", { maxAge: 15000 });
  const custom: CustomTemplate[] | null = uploaded ? uploaded.templates ?? [] : null, customError = uploaded?.error ?? "";
  const setCustom = (fn: (l: CustomTemplate[] | null) => CustomTemplate[]) => mutateUploaded((d) => ({ ...(d ?? {}), templates: fn(d?.templates ?? null) }));
  const [thumbs, setThumbs] = useState<Record<string, string>>({}), thumbsRef = useRef<Record<string, string>>({});
  const [limit, setLimit] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [type, setType] = useState<"all" | "invitation" | "greeting">("all"), [cat, setCat] = useState("all"), [status, setStatus] = useState<Status>("all"), [source, setSource] = useState<"all" | "builtin" | "custom">("all"), [q, setQ] = useState("");


  const items: Item[] = useMemo(() => {
    const b: Item[] = BUILT_IN.map((t) => { const f = flags[t.id]; return { key: `b:${t.id}`, source: "builtin", id: t.id, name: t.name, kind: t.category === "festival" ? "greeting" : "invitation", category: t.category, premium: access[t.id]?.premium ?? !!t.premium, unlockPaise: access[t.id]?.unlockPaise ?? null, status: f.deleted ? "removed" : f.enabled ? "active" : "hidden", builtIn: t }; });
    const c: Item[] = (custom ?? []).map((t) => ({ key: `c:${t.id}`, source: "custom", id: t.id, name: t.title, kind: t.kind, category: t.category, premium: !!t.premium, unlockPaise: t.unlock_price_paise ?? null, status: t.is_active ? "active" : "hidden", custom: t }));
    return [...c, ...b];
  }, [flags, access, custom]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return items.filter((i) => (type === "all" || i.kind === type) && (cat === "all" || i.category === cat) && (source === "all" || i.source === source)
      && (status === "all" ? i.status !== "removed" : i.status === status) && (!needle || `${i.name} ${i.id} ${i.category}`.toLowerCase().includes(needle)));
  }, [items, type, cat, source, status, q]);
  useEffect(() => { setLimit(PAGE); }, [type, cat, status, source, q]); // a new filter starts from the first page
  const visible = useMemo(() => shown.slice(0, limit), [shown, limit]);
  // Live thumbnails for built-in designs: the studio's own renderer, only for the cards on screen, one at a time (so a 60+ design list never stalls the page).
  const wanted = visible.filter((i) => i.builtIn).map((i) => i.builtIn!).map((t) => t.id).join(",");
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const id of wanted.split(",").filter(Boolean)) {
        if (!live) return; if (thumbsRef.current[id]) continue;
        const t = BUILT_IN.find((x) => x.id === id); if (!t) continue;
        try { const c = await renderWeddingCard({ template: t, details: { ...sampleFor(t.defaultEvent), lang: "en" }, width: 240 }); thumbsRef.current[id] = c.toDataURL("image/jpeg", 0.78); if (live) setThumbs({ ...thumbsRef.current }); } catch { /* a thumbnail failing never blocks management */ }
        await new Promise((r) => setTimeout(r, 0)); // yield to the browser between renders
      }
    })();
    return () => { live = false; };
  }, [wanted]);
  const counts = { total: items.filter((i) => i.status !== "removed").length, live: items.filter((i) => i.status === "active").length, removed: items.filter((i) => i.status === "removed").length };

  // ── built-in actions (invitation_template_settings) ──
  const patchBuiltIn = async (id: string, body: Record<string, unknown>, ok: string, optimistic: () => void, rollback: () => void) => {
    optimistic(); setBusy(id);
    try {
      const res = await fetch("/api/admin/invitations/templates", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ templateId: id, ...body }) });
      const j = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(j.error || `Request failed (${res.status})`);
      toast(ok);
    } catch (e) { rollback(); toast.error(e instanceof Error ? e.message : "Couldn't save the change."); } finally { setBusy(null); }
  };
  const setFlag = (t: Item, change: Partial<Flags>, ok: string) => { const before = flags[t.id]; void patchBuiltIn(t.id, change, ok, () => setFlags((f) => ({ ...f, [t.id]: { ...f[t.id], ...change } })), () => setFlags((f) => ({ ...f, [t.id]: before }))); };
  const setBuiltInPrice = (t: Item, change: { premium?: boolean | null; unlockPricePaise?: number | null }) => {
    const before = access[t.id];
    void patchBuiltIn(t.id, change, "Saved.", () => setAccess((a) => ({ ...a, [t.id]: { premium: change.premium !== undefined ? change.premium : a[t.id]?.premium ?? null, unlockPaise: change.unlockPricePaise !== undefined ? change.unlockPricePaise : a[t.id]?.unlockPaise ?? null } })), () => setAccess((a) => ({ ...a, [t.id]: before ?? { premium: null, unlockPaise: null } })));
  };
  // ── uploaded-template actions (custom_templates) ──
  const patchCustom = async (t: CustomTemplate, patch: Partial<Pick<CustomTemplate, "is_active" | "premium" | "unlock_price_paise">>) => {
    setCustom((l) => (l ?? []).map((x) => (x.id === t.id ? { ...x, ...patch } : x)));
    const r = await fetch("/api/admin/templates", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: t.id, ...patch }) });
    if (!r.ok) { const j = await r.json().catch(() => ({})); setCustom((l) => (l ?? []).map((x) => (x.id === t.id ? t : x))); toast.error(r.status === 500 && /premium|unlock/.test(JSON.stringify(patch)) ? "Couldn't save. Run supabase/wallet.sql first (it adds the premium columns)." : j.error ?? "Couldn't save."); }
  };
  const removeCustom = async (t: CustomTemplate) => {
    if (!(await popup.confirm({ title: `Delete “${t.title}”?`, message: "This permanently removes the template and its file. It can't be undone.", confirmLabel: "Delete forever", tone: "danger" }))) return;
    setBusy(t.id);
    const r = await fetch("/api/admin/templates", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: t.id }) });
    setBusy(null);
    if (r.ok) { setCustom((l) => (l ?? []).filter((x) => x.id !== t.id)); toast("Deleted."); } else toast.error("Couldn't delete that template.");
  };

  const typeChips: ["all" | "invitation" | "greeting", string][] = [["all", "All"], ["invitation", "Invitation"], ["greeting", "Greeting"]];
  const catChips = ["all", ...TEMPLATE_CATEGORIES.map((c) => c.id)];
  const statusChips: [Status, string][] = [["all", "All"], ["active", "Active"], ["hidden", "Hidden (Off)"], ["removed", `Removed (${counts.removed})`]];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-[-0.03em] text-slate-900 dark:text-white">Templates</h1>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">Every card and video template on the platform, built-in and uploaded. Turn any template off, remove it, or make it Premium. Changes reach the client studio within seconds. {counts.live} of {counts.total} are live. <a href="#upload-templates" className="font-bold text-[#D12014] underline">Upload new templates ↓</a> · <Link href="/admin/wallets" className="font-bold text-[#D12014] underline">Default prices</Link></p>
      </div>
      {!available && <p role="alert" className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />Built-in changes can&apos;t be saved yet: set SUPABASE_SERVICE_ROLE_KEY and run the invitation_template_settings SQL from supabase/schema.sql.</p>}
      {customError && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">{customError}</p>}

      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-700 dark:bg-slate-900" aria-label="Template library" data-template-library>
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative min-w-[14rem] flex-1 sm:max-w-sm"><span className="sr-only">Search templates</span><Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, id or category" className="h-11 w-full rounded-lg border border-slate-300 bg-white pr-3 pl-9 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" /></label>
          <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Source <select value={source} onChange={(e) => setSource(e.target.value as typeof source)} aria-label="Source" className="ml-1 h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"><option value="all">All sources</option><option value="builtin">Built-in</option><option value="custom">Uploaded</option></select></label>
        </div>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Type">{typeChips.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={type === id} onClick={() => setType(id)} className={chip(type === id)}>{label}</button>)}</div>
        <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Category">{catChips.map((id) => <button key={id} type="button" role="tab" aria-selected={cat === id} onClick={() => setCat(id)} className={cn(chip(cat === id), "snap-start")}>{id === "all" ? "All categories" : CAT_LABEL[id]}</button>)}</div>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Status">{statusChips.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={status === id} onClick={() => setStatus(id)} className={chip(status === id)}>{id === "removed" && <ArchiveRestore className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />}{label}</button>)}</div>
        <p className="text-xs font-semibold text-slate-600 dark:text-slate-300" aria-live="polite">{visible.length} of {shown.length} template{shown.length === 1 ? "" : "s"} shown{custom === null && " · loading uploaded templates…"}</p>

        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {visible.map((i) => {
            const pending = busy === i.id, removed = i.status === "removed", off = i.status !== "active";
            const priceOf = i.unlockPaise;
            const setPremium = (v: boolean) => (i.builtIn ? setBuiltInPrice(i, { premium: v }) : void patchCustom(i.custom!, { premium: v }));
            const setPrice = (paise: number | null) => (i.builtIn ? setBuiltInPrice(i, { unlockPricePaise: paise }) : void patchCustom(i.custom!, { unlock_price_paise: paise }));
            return (
              <li key={i.key} data-template-card={i.id} data-source={i.source} className={cn("flex flex-col rounded-xl border bg-white p-2.5 dark:bg-[#131416]", removed ? "border-dashed border-slate-300 dark:border-slate-600" : "border-[#E2E8F0] dark:border-slate-700")}>
                <div className={cn("aspect-[1080/1500] w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-white/5", off && "opacity-50 grayscale")}>
                  {i.custom ? (i.custom.media_type === "video" ? <video src={i.custom.media_url} muted playsInline preload="none" className="h-full w-full object-cover" /> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={i.custom.media_url} alt="" loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" />)
                    : thumbs[i.id] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={thumbs[i.id]} alt={`${i.name} template`} loading="lazy" decoding="async" draggable={false} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-slate-400" aria-hidden="true" /></div>}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", i.source === "custom" ? "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200" : "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200")}>{i.source === "custom" ? "Uploaded" : "Built-in"}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">{i.kind === "greeting" ? "Greeting" : "Invitation"} · {CAT_LABEL[i.category] ?? i.category}</span>
                  {i.premium && <span className="rounded-full bg-[#B8860B]/15 px-2 py-0.5 text-[10px] font-bold text-[#7A5A00] dark:text-[#E3BE5C]">Premium</span>}
                  <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", removed ? "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200" : i.status === "active" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200" : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200")}>{removed ? "Removed" : i.status === "active" ? "Active" : "Hidden"}</span>
                </div>
                <p className="mt-1.5 text-sm leading-tight font-bold text-slate-900 dark:text-white">{i.name}</p>
                {i.builtIn && <p className="font-mono text-[11px] break-all text-slate-500 dark:text-slate-400">{i.id}</p>}
                {!removed && (
                  <div className="mt-2 space-y-1.5" data-template-pricing={i.id}>
                    <div role="radiogroup" aria-label={`${i.name} access`} className="flex gap-1">
                      {([["Free", false], ["Premium", true]] as const).map(([label, v]) => <button key={label} type="button" role="radio" aria-checked={i.premium === v} disabled={pending} onClick={() => setPremium(v)} className={cn("min-h-9 flex-1 rounded-md border px-2 text-[11px] font-bold", i.premium === v ? "border-[#D12014] bg-[#D12014] text-white" : "border-slate-300 text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200")}>{label}</button>)}
                    </div>
                    {i.premium && (
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200">Unlock ₹
                        <input type="number" min={0} step={1} aria-label={`${i.name} unlock price in rupees`} placeholder={String(defaultUnlockPaise / 100)} defaultValue={priceOf != null ? priceOf / 100 : ""} onBlur={(e) => { const v = e.target.value.trim(); setPrice(v === "" ? null : Math.max(0, Math.round(Number(v) * 100))); }} className="h-9 w-20 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
                        <span className="font-normal text-slate-500">blank = default</span>
                      </label>
                    )}
                  </div>
                )}
                <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                  {removed ? (
                    <button type="button" disabled={pending} onClick={() => setFlag(i, { deleted: false }, `Restored “${i.name}”.`)} className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md bg-[#0A0B0D] px-3 text-xs font-bold text-white hover:bg-[#17181C] disabled:opacity-60 dark:bg-white dark:text-slate-900"><ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" /> Restore to studio</button>
                  ) : (
                    <>
                      <button type="button" role="switch" aria-checked={i.status === "active"} aria-label={`${i.status === "active" ? "Turn off" : "Turn on"} ${i.name}`} disabled={pending} data-toggle={i.id}
                        onClick={() => (i.builtIn ? setFlag(i, { enabled: i.status !== "active" }, i.status === "active" ? `Turned off “${i.name}”.` : `Turned on “${i.name}”.`) : void patchCustom(i.custom!, { is_active: !i.custom!.is_active }))} className="inline-flex min-h-11 items-center gap-2 text-xs font-bold text-slate-800 disabled:opacity-60 dark:text-slate-100">
                        <span className={cn("relative h-6 w-11 shrink-0 rounded-full transition-colors", i.status === "active" ? "bg-emerald-600" : "bg-slate-400 dark:bg-slate-600")}><span className={cn("absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", i.status === "active" && "translate-x-5")} /></span>
                        {i.status === "active" ? "Active" : "Off"}
                      </button>
                      <button type="button" disabled={pending} aria-label={`${i.builtIn ? "Remove from studio" : "Delete"} ${i.name}`} data-delete={i.id} onClick={async () => { if (i.builtIn) { if (await popup.confirm({ title: `Remove “${i.name}” from the studio?`, message: "Clients will no longer see it. You can restore it any time from the Removed tab.", confirmLabel: "Remove from studio", tone: "danger" })) setFlag(i, { deleted: true }, `Removed “${i.name}”. Restore it from the Removed tab.`); } else void removeCustom(i.custom!); }} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md p-1.5 text-red-700 hover:bg-red-50 disabled:opacity-50 dark:text-red-300 dark:hover:bg-red-500/10">{pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Trash2 className="h-4 w-4" aria-hidden="true" />}</button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {shown.length > limit && <div className="text-center"><button type="button" onClick={() => setLimit((l) => l + PAGE)} data-load-more className="btn-fx inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-5 text-sm font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/5">Load more ({shown.length - limit} left)</button></div>}
        {shown.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">{custom === null ? "Loading…" : "No templates match these filters."}</p>}
      </section>

      <CompanyUploads onAdded={(t) => { setCustom((l) => [t, ...(l ?? [])]); void reloadUploaded().catch(() => undefined); }} />
    </div>
  );
}
