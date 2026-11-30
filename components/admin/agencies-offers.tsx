"use client";

import { Check, Loader2, Pause, Play, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { usePopup, useToast } from "@/components/ui/toast";
import { mutateCache, useSwr } from "@/lib/swr-lite";
import type { AgencyStatus } from "@/lib/agency-shared";
import { cn } from "@/lib/utils";

interface Agency { id: string; userId: string | null; agencyName: string; contactName: string; email: string; phone: string; place: string; status: AgencyStatus; customOfferPercent: number | null; approvedAt: string | null; createdAt: string }
interface Data { agencies: Agency[]; defaultOfferPercent: number }
const URL_ = "/api/admin/agencies";
const card = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6 dark:border-slate-700 dark:bg-slate-900";
const field = "h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100";
const btn = "btn-fx inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-4 text-sm font-bold disabled:opacity-60";
const when = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });
const BADGE: Record<AgencyStatus, string> = { approved: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200", pending: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200", rejected: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200", suspended: "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100" };
const LABEL: Record<AgencyStatus, string> = { approved: "Approved", pending: "Pending", rejected: "Rejected", suspended: "Suspended" };

/** /admin/agencies: the default offer %, pending sign-ups to approve or reject, and the directory with each agency's own offer %. */
export function AgenciesOffers() {
  const toast = useToast(), popup = usePopup();
  const { data, error, reload } = useSwr<Data>(URL_, { maxAge: 10000 });
  const [busy, setBusy] = useState<string | null>(null), [q, setQ] = useState("");
  const agencies = data?.agencies ?? null, def = data?.defaultOfferPercent ?? 0;
  const [defInput, setDefInput] = useState(""), defDirty = useRef(false);
  useEffect(() => { if (data && !defDirty.current) setDefInput(String(data.defaultOfferPercent)); }, [data]);

  const call = async (body: Record<string, unknown>, optimistic?: (d: Data) => Data): Promise<boolean> => {
    if (optimistic) mutateCache<Data>(URL_, (d) => (d ? optimistic(d) : d as never)); // instant, rolled back by the reload below if it fails
    const r = await fetch(URL_, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error ?? "Couldn't save the change."); void reload().catch(() => undefined); return false; }
    return true;
  };
  const setStatus = (a: Agency, status: AgencyStatus) => (d: Data): Data => ({ ...d, agencies: d.agencies.map((x) => (x.id === a.id ? { ...x, status, approvedAt: status === "approved" ? new Date().toISOString() : x.approvedAt } : x)) });

  const decide = async (a: Agency, action: "approve" | "reject" | "suspend" | "reactivate") => {
    const copy = {
      approve: { title: `Approve ${a.agencyName || a.contactName}?`, message: `${a.email} will be able to sign in and use the agency features straight away, with the offer % you set below.`, confirmLabel: "Approve", tone: "brand" as const, done: `${a.agencyName || a.email} approved` },
      reject: { title: `Reject ${a.agencyName || a.contactName}?`, message: "They stay blocked from agency features. You can approve the account later if you change your mind.", confirmLabel: "Reject", tone: "danger" as const, done: `${a.agencyName || a.email} rejected` },
      suspend: { title: `Suspend ${a.agencyName || a.contactName}?`, message: "They lose agency access and their offer % immediately until you reactivate them.", confirmLabel: "Suspend", tone: "danger" as const, done: `${a.agencyName || a.email} suspended` },
      reactivate: { title: `Reactivate ${a.agencyName || a.contactName}?`, message: "Agency access and their offer % come back straight away.", confirmLabel: "Reactivate", tone: "brand" as const, done: `${a.agencyName || a.email} reactivated` },
    }[action];
    if (!(await popup.confirm({ title: copy.title, message: copy.message, confirmLabel: copy.confirmLabel, tone: copy.tone }))) return;
    setBusy(a.id);
    const ok = await call({ action, id: a.id }, setStatus(a, ({ approve: "approved", reactivate: "approved", reject: "rejected", suspend: "suspended" } as const)[action]));
    setBusy(null);
    if (ok) toast(copy.done);
  };
  const saveOffer = async (a: Agency, raw: string) => {
    const v = raw.trim() === "" ? null : Number(raw);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 100)) { toast.error("Enter an offer between 0 and 100."); return; }
    if (v === a.customOfferPercent) return;
    setBusy(a.id);
    const ok = await call({ action: "offer", id: a.id, percent: v }, (d) => ({ ...d, agencies: d.agencies.map((x) => (x.id === a.id ? { ...x, customOfferPercent: v } : x)) }));
    setBusy(null);
    if (ok) toast(v === null ? `${a.agencyName || a.email} now uses the default offer (${def}%)` : `${a.agencyName || a.email}: individual offer set to ${v}%`);
  };
  const saveDefault = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = Number(defInput);
    if (!Number.isFinite(v) || v < 0 || v > 100) { toast.error("Enter a default offer between 0 and 100."); return; }
    setBusy("default");
    const ok = await call({ action: "default", percent: v }, (d) => ({ ...d, defaultOfferPercent: v }));
    setBusy(null);
    if (ok) { defDirty.current = false; toast(`Default agency offer set to ${v}%`); }
  };

  const pending = useMemo(() => (agencies ?? []).filter((a) => a.status === "pending"), [agencies]);
  const needle = q.trim().toLowerCase();
  const directory = useMemo(() => (agencies ?? []).filter((a) => !needle || `${a.agencyName} ${a.contactName} ${a.email} ${a.phone} ${a.place}`.toLowerCase().includes(needle)), [agencies, needle]);

  return (
    <div className="space-y-6">
      <div><h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">Agencies &amp; Offers</h1>
        <p className="mt-1 text-sm text-slate-700 dark:text-slate-300">Approve agency sign-ups and set the offer % each approved agency gets on its newspaper ad bills. The offer is applied on the server from the agency&apos;s own account, and recorded on every bill.</p></div>
      {error && !data && <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">{error}</p>}

      <section className={card} aria-labelledby="def-h">
        <h2 id="def-h" className="mb-1 text-lg font-bold text-slate-900 dark:text-white">Default agency offer</h2>
        <p className="mb-3 text-xs text-slate-600 dark:text-slate-300">Applied to every approved agency that has no individual offer below.</p>
        <form onSubmit={saveDefault} className="flex flex-wrap items-end gap-3">
          <div><label htmlFor="def-pct" className="mb-1 block text-sm font-semibold text-slate-800 dark:text-slate-100">Default offer (%)</label>
            <div className="relative"><input id="def-pct" data-default-offer type="number" min={0} max={100} step="0.25" value={defInput} onChange={(e) => { defDirty.current = true; setDefInput(e.target.value); }} className={cn(field, "w-36 pr-8")} /><span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm font-bold text-slate-500">%</span></div></div>
          <button type="submit" disabled={busy === "default" || !data} className={cn(btn, "bg-[#D12014] text-white hover:bg-[#A91400]")}>{busy === "default" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}Save default</button>
        </form>
      </section>

      <section className={card} aria-labelledby="pen-h" data-pending-agencies>
        <h2 id="pen-h" className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">Pending agency requests <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", pending.length ? BADGE.pending : "bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300")}>{pending.length}</span></h2>
        {agencies === null ? <Loader2 className="h-5 w-5 animate-spin text-slate-500" aria-label="Loading" /> : pending.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">No agencies are waiting for approval.</p> : (
          <ul className="space-y-3">
            {pending.map((a) => (
              <li key={a.id} data-pending-row={a.id} className="flex flex-col gap-3 rounded-xl border border-amber-300/60 bg-amber-50/60 p-3 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/30 dark:bg-amber-500/5">
                <div className="min-w-0 text-sm"><p className="font-bold text-slate-900 dark:text-white">{a.agencyName || "(no agency name)"}</p>
                  <p className="text-slate-700 dark:text-slate-200">{a.contactName || "(no contact name)"} · {a.phone || "no phone"}</p>
                  <p className="truncate text-slate-700 dark:text-slate-200">{a.email}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{a.place || "no place given"} · requested {when.format(new Date(a.createdAt))}</p></div>
                <div className="flex shrink-0 gap-2">
                  <button type="button" disabled={busy === a.id} onClick={() => void decide(a, "approve")} data-approve className={cn(btn, "bg-emerald-600 text-white hover:bg-emerald-700")}><Check className="h-4 w-4" aria-hidden="true" />Approve</button>
                  <button type="button" disabled={busy === a.id} onClick={() => void decide(a, "reject")} data-reject className={cn(btn, "border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-500/50 dark:text-red-300 dark:hover:bg-red-500/10")}><X className="h-4 w-4" aria-hidden="true" />Reject</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card} aria-labelledby="dir-h">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <h2 id="dir-h" className="text-lg font-bold text-slate-900 dark:text-white">All agencies {agencies && <span className="text-sm font-semibold text-slate-500">({directory.length})</span>}</h2>
          <label className="relative w-full sm:w-72"><span className="sr-only">Search agencies</span><Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, phone, place" className={cn(field, "w-full pl-9")} /></label>
        </div>
        {agencies === null ? <Loader2 className="h-5 w-5 animate-spin text-slate-500" aria-label="Loading" /> : directory.length === 0 ? <p className="rounded-lg border border-dashed border-slate-300 p-5 text-center text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">{needle ? "No agencies match." : "No agencies have registered yet."}</p> : (
          <div className="relative overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="bg-slate-50 text-left text-[11px] font-bold tracking-wide text-slate-600 uppercase dark:bg-white/5 dark:text-slate-300"><tr><th className="px-3 py-2">Agency</th><th className="px-3 py-2">Contact</th><th className="px-3 py-2">Status</th><th className="px-3 py-2 text-right">Effective offer</th><th className="px-3 py-2">Individual offer %</th><th className="px-3 py-2"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {directory.map((a) => {
                  const eff = a.status === "approved" ? a.customOfferPercent ?? def : 0;
                  return (
                    <tr key={a.id} data-agency-row={a.id} className="border-t border-slate-200 align-middle dark:border-slate-700">
                      <td className="px-3 py-2"><p className="font-semibold text-slate-900 dark:text-white">{a.agencyName || "(no name)"}</p><p className="text-xs text-slate-600 dark:text-slate-300">{a.place}</p></td>
                      <td className="px-3 py-2 text-xs text-slate-700 dark:text-slate-200"><p>{a.contactName}</p><p>{a.phone}</p><p className="break-all">{a.email}</p></td>
                      <td className="px-3 py-2"><span className={cn("inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold", BADGE[a.status])}>{LABEL[a.status]}</span></td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums text-slate-900 dark:text-white">{eff}%<span className="block text-[10px] font-normal text-slate-500">{a.status !== "approved" ? "not active" : a.customOfferPercent != null ? "individual" : "default"}</span></td>
                      <td className="px-3 py-2">
                        <form onSubmit={(e) => { e.preventDefault(); void saveOffer(a, String(new FormData(e.currentTarget).get("pct") ?? "")); }} className="flex items-center gap-1.5">
                          <input key={`${a.id}-${a.customOfferPercent}`} name="pct" type="number" min={0} max={100} step="0.25" defaultValue={a.customOfferPercent ?? ""} placeholder={`default ${def}`} aria-label={`Individual offer percent for ${a.agencyName || a.email}`} className={cn(field, "w-28")} />
                          <button type="submit" disabled={busy === a.id} className={cn(btn, "min-h-11 border border-slate-300 px-3 text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/5")}>Save</button>
                        </form>
                        <p className="mt-0.5 text-[10px] text-slate-500">Clear it to use the default</p>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {a.status === "approved" && <button type="button" disabled={busy === a.id} onClick={() => void decide(a, "suspend")} className={cn(btn, "border border-slate-300 px-3 text-slate-800 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-100 dark:hover:bg-white/5")}><Pause className="h-3.5 w-3.5" aria-hidden="true" />Suspend</button>}
                        {a.status === "suspended" && <button type="button" disabled={busy === a.id} onClick={() => void decide(a, "reactivate")} className={cn(btn, "bg-emerald-600 px-3 text-white hover:bg-emerald-700")}><Play className="h-3.5 w-3.5" aria-hidden="true" />Reactivate</button>}
                        {(a.status === "pending" || a.status === "rejected") && <button type="button" disabled={busy === a.id} onClick={() => void decide(a, "approve")} className={cn(btn, "bg-emerald-600 px-3 text-white hover:bg-emerald-700")}><Check className="h-3.5 w-3.5" aria-hidden="true" />Approve</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
