import { NextResponse } from "next/server";
import { requestPdfPath } from "@/lib/ad-pdf-shared";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import { NP_SETUP_HINT, NP_STATUSES, type NpStatus } from "@/lib/newspaper-requests";

export const dynamic = "force-dynamic";
const COLS = "id, submitted_by_user_id, akshaya_centre_name, contact_phone, newspaper_name, edition, ad_category, publish_date, ad_matter, artwork_url, estimated_amount, payment_amount, payment_method, transaction_ref, payment_date, payment_screenshot_url, payment_status, payment_verified_at, payment_note, status, admin_note, created_at, updated_at";

/** Admin only: every Akshaya request, newest first. ?status=all|pending|approved|rejected|published and ?q=search. Also returns per-status counts for the tabs. */
export async function GET(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? "all";
  if (status !== "all" && !NP_STATUSES.includes(status as NpStatus)) return NextResponse.json({ error: "Unknown status filter." }, { status: 400, headers: NO_STORE });
  // Keep only characters that are safe inside a PostgREST or() filter (no commas, parentheses, wildcards or quotes).
  const q = (url.searchParams.get("q") ?? "").replace(/[^\p{L}\p{N}\s.\-+@]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);

  let query = g.admin.from("newspaper_ad_requests").select(COLS).order("created_at", { ascending: false }).limit(500);
  if (status !== "all") query = query.eq("status", status);
  if (q) query = query.or(["akshaya_centre_name", "contact_phone", "newspaper_name", "edition", "ad_category", "ad_matter", "transaction_ref"].map((c) => `${c}.ilike.%${q}%`).join(","));

  const head = { count: "exact", head: true } as const;
  const [rows, ...cs] = await Promise.all([query, ...NP_STATUSES.map((s) => g.admin.from("newspaper_ad_requests").select("id", head).eq("status", s))]);
  if (rows.error) {
    console.error("[admin/newspaper-requests GET]", rows.error.message);
    return NextResponse.json({ error: `Couldn't load requests. ${NP_SETUP_HINT}` }, { status: 502, headers: NO_STORE });
  }
  // The Ad PDF has a fixed name per request, so one folder listing tells which requests have one (no extra database column).
  const pdfs = new Set<string>();
  try { const l = await g.admin.storage.from(TEMPLATE_BUCKET).list("newspaper-requests/pdfs", { limit: 1000, sortBy: { column: "created_at", order: "desc" } }); for (const f of l.data ?? []) pdfs.add(f.name); } catch { /* no PDF buttons */ }
  const requests = (rows.data ?? []).map((r) => { const id = (r as { id: string }).id; return { ...r, ad_pdf_url: pdfs.has(`${id}.pdf`) ? g.admin.storage.from(TEMPLATE_BUCKET).getPublicUrl(requestPdfPath(id)).data.publicUrl : null }; });
  const counts = Object.fromEntries(NP_STATUSES.map((s, i) => [s, cs[i].count ?? 0])) as Record<NpStatus, number>;
  return NextResponse.json({ requests, counts: { ...counts, all: NP_STATUSES.reduce((n, s) => n + counts[s], 0) } }, { headers: NO_STORE });
}
