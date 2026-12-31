"use client";

import { ChevronDown, ClipboardList, Download, Loader2, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "@/lib/auth";
import type { Order, OrderTone } from "@/lib/orders";
import { formatINR } from "@/lib/utils";

const TONE: Record<OrderTone, string> = {
	amber: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200",
	blue: "bg-blue-100 text-blue-900 dark:bg-blue-500/20 dark:text-blue-200",
	green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200",
	red: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-200",
	slate: "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
};
const fmtDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Header button + slide-over drawer: the signed-in account's active orders and past history, with live statuses (no page change). */
export function OrdersMenu() {
	const { user } = useAuth();
	const [open, setOpen] = useState(false), [orders, setOrders] = useState<Order[] | null>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
	const [tab, setTab] = useState<"active" | "history">("active"), [expanded, setExpanded] = useState<string | null>(null);
	const signedIn = !!user;

	const load = useCallback(async (quiet = false) => {
		if (!quiet) setBusy(true);
		try {
			const r = await fetch("/api/orders", { cache: "no-store" });
			if (!r.ok) throw new Error(String(r.status));
			setOrders(((await r.json()) as { orders: Order[] }).orders ?? []); setFailed(false);
		} catch { if (!quiet) setFailed(true); }
		finally { if (!quiet) setBusy(false); }
	}, []);

	// Badge: refresh quietly on mount and every minute while the tab is visible. While the drawer is open, every 10 s.
	useEffect(() => {
		if (!signedIn) return;
		void load(true);
		const t = setInterval(() => { if (!document.hidden) void load(true); }, open ? 10_000 : 60_000);
		return () => clearInterval(t);
	}, [signedIn, open, load]);

	useEffect(() => {
		if (!open) return;
		void load();
		const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
		document.addEventListener("keydown", esc);
		const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
		return () => { document.removeEventListener("keydown", esc); document.body.style.overflow = prev; };
	}, [open, load]);

	if (!signedIn) return null;
	const active = (orders ?? []).filter((o) => o.bucket === "active"), history = (orders ?? []).filter((o) => o.bucket === "history");
	const list = tab === "active" ? active : history;

	return (
		<>
			<button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={active.length ? `Orders, ${active.length} active` : "Orders"}
				className="relative flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acc-hi-t dark:border-[#353638] dark:text-slate-200 dark:hover:border-slate-400 dark:hover:text-white">
				<ClipboardList className="h-4 w-4" aria-hidden="true" />
				<span className="hidden lg:inline">Orders</span>
				{active.length > 0 && <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-acc px-1 text-[10px] leading-none font-bold text-white dark:text-white [.agency-theme_&]:bg-[#FFBA08] [.agency-theme_&]:text-[#0A2472]">{active.length}</span>}
			</button>
			{open && createPortal(
				<div className="fixed inset-0 z-[80] flex justify-end" role="dialog" aria-modal="true" aria-label="My orders">
					<button type="button" aria-label="Close orders" onClick={() => setOpen(false)} className="absolute inset-0 cursor-default bg-black/50" tabIndex={-1} />
					<aside className="relative flex h-full w-full max-w-md flex-col bg-white text-slate-900 shadow-2xl dark:bg-[#131416] dark:text-white [.agency-theme_&]:bg-[#F5FAFF] dark:[.agency-theme_&]:bg-[#131416]">
						<header className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-white/10">
							<h2 className="text-lg font-extrabold">My orders</h2>
							<div className="flex items-center gap-1">
								<button type="button" onClick={() => void load()} disabled={busy} aria-label="Refresh" className="rounded-md p-2 hover:bg-slate-100 dark:hover:bg-white/10"><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /></button>
								<button type="button" onClick={() => setOpen(false)} aria-label="Close" className="rounded-md p-2 hover:bg-slate-100 dark:hover:bg-white/10"><X className="h-5 w-5" /></button>
							</div>
						</header>
						<div role="tablist" className="grid grid-cols-2 border-b border-slate-200 dark:border-white/10">
							{([["active", `Current / Active (${active.length})`], ["history", `Past History (${history.length})`]] as const).map(([k, label]) => (
								<button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
									className={`px-3 py-2.5 text-sm font-bold transition-colors ${tab === k ? "border-b-2 border-acc text-acc-t dark:border-acc-hi-t dark:text-acc-hi-t [.agency-theme_&]:border-[#FFBA08]" : "border-b-2 border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"}`}>{label}</button>
							))}
						</div>
						<div className="flex-1 overflow-y-auto p-3">
							{orders === null && !failed && <p className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading your orders…</p>}
							{failed && orders === null && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">Couldn&apos;t load your orders. Tap refresh to try again.</p>}
							{orders !== null && list.length === 0 && <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">{tab === "active" ? "No active orders right now." : "No past orders yet."}</p>}
							<ul className="space-y-2">
								{list.map((o) => {
									const isOpen = expanded === o.id;
									return (
										<li key={o.id} className="rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-white/5 [.agency-theme_&]:border-[#BAE6FD] dark:[.agency-theme_&]:border-white/10">
											<button type="button" onClick={() => setExpanded(isOpen ? null : o.id)} aria-expanded={isOpen} className="flex w-full items-start gap-2 p-3 text-left">
												<div className="min-w-0 flex-1">
													<div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-bold">{o.code}</span><span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${TONE[o.tone]}`}>{o.status}</span></div>
													<p className="mt-1 truncate text-sm font-semibold">{o.publication}{o.edition ? ` · ${o.edition}` : ""}</p>
													<p className="text-xs text-slate-600 dark:text-slate-300">{o.releaseDates[0] ? `Release ${fmtDate(o.releaseDates[0])}${o.releaseDates.length > 1 ? ` +${o.releaseDates.length - 1}` : ""}` : "No date"}{o.amount != null ? ` · ${formatINR(o.amount, { decimals: true })}` : ""}</p>
												</div>
												<ChevronDown className={`mt-1 h-4 w-4 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden="true" />
											</button>
											{isOpen && (
												<dl className="space-y-1 border-t border-slate-100 px-3 py-2.5 text-xs dark:border-white/10">
													<div className="flex justify-between gap-3"><dt className="text-slate-500 dark:text-slate-400">{o.kind === "booking" ? "Booking ID" : "Request ID"}</dt><dd className="font-mono font-semibold">{o.code}</dd></div>
													{o.roNumber && <div className="flex justify-between gap-3"><dt className="text-slate-500 dark:text-slate-400">RO number</dt><dd className="font-mono font-semibold">{o.roNumber}</dd></div>}
													<div className="flex justify-between gap-3"><dt className="text-slate-500 dark:text-slate-400">Publication</dt><dd className="text-right font-semibold">{o.publication}</dd></div>
													{o.edition && <div className="flex justify-between gap-3"><dt className="text-slate-500 dark:text-slate-400">Edition</dt><dd className="text-right font-semibold">{o.edition}</dd></div>}
													<div className="flex justify-between gap-3"><dt className="text-slate-500 dark:text-slate-400">Release date(s)</dt><dd className="text-right font-semibold">{o.releaseDates.map(fmtDate).join(", ") || "—"}</dd></div>
													{o.amount != null && <div className="flex justify-between gap-3"><dt className="text-slate-500 dark:text-slate-400">Net payable</dt><dd className="font-bold">{formatINR(o.amount, { decimals: true })}</dd></div>}
													<div className="flex justify-between gap-3"><dt className="text-slate-500 dark:text-slate-400">Placed</dt><dd>{new Date(o.createdAt).toLocaleString("en-IN")}</dd></div>
													{o.note && <p className="rounded-md bg-red-50 p-2 text-red-800 dark:bg-red-500/10 dark:text-red-200"><b>Reason:</b> {o.note}</p>}
													{o.pdfUrl && <a href={o.pdfUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-acc px-3 py-1.5 font-bold text-acc-t hover:bg-acc/5 dark:border-acc-hi-t dark:text-acc-hi-t"><Download className="h-3.5 w-3.5" aria-hidden="true" /> Release Order / Ad PDF</a>}
												</dl>
											)}
										</li>
									);
								})}
							</ul>
						</div>
					</aside>
				</div>,
				document.body,
			)}
		</>
	);
}
