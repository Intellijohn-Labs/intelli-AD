import { NextResponse } from "next/server";
import { z } from "zod";
import { AGENCY_COLS, defaultOfferPercent, type AgencyRow } from "@/lib/agency-server";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";

export const dynamic = "force-dynamic";
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });
const SETUP = "Run supabase/agencies.sql in the Supabase SQL editor.";
const PARTNER = new Set(["agency", "akshaya"]);

/** Admin only: every agency account (newest first) and the default offer %. Light columns only; capped at 500 rows. */
export async function GET(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const [list, def] = await Promise.all([g.admin.from("agency_accounts").select(AGENCY_COLS).order("created_at", { ascending: false }).limit(500), defaultOfferPercent(g.admin)]);
  if (list.error || def === null) return fail(503, `Agencies aren't set up yet. ${SETUP}`);
  const agencies = ((list.data ?? []) as AgencyRow[]).map((a) => ({ id: a.id, userId: a.user_id, agencyName: a.agency_name, contactName: a.contact_name, email: a.email, phone: a.phone, place: a.district_or_place, status: a.status, customOfferPercent: a.custom_offer_percent == null ? null : Number(a.custom_offer_percent), approvedAt: a.approved_at, createdAt: a.created_at }));
  return NextResponse.json({ agencies, defaultOfferPercent: def }, { headers: NO_STORE });
}

const pct = z.number().min(0, "Offer can't be below 0%.").max(100, "Offer can't be above 100%.").refine((n) => Math.round(n * 100) === n * 100, "Use at most two decimals.");
const patch = z.discriminatedUnion("action", [
  z.object({ action: z.literal("approve"), id: z.string().uuid() }), z.object({ action: z.literal("reject"), id: z.string().uuid() }),
  z.object({ action: z.literal("suspend"), id: z.string().uuid() }), z.object({ action: z.literal("reactivate"), id: z.string().uuid() }),
  z.object({ action: z.literal("offer"), id: z.string().uuid(), percent: pct.nullable() }), // null clears the custom offer: back to the default
  z.object({ action: z.literal("default"), percent: pct }),
]);

/** Sets the partner role on the linked login (approve) or takes it away (reject / suspend). Never touches admins. */
async function syncRole(admin: NonNullable<Awaited<ReturnType<typeof adminGate>>["admin"]>, a: AgencyRow, grant: boolean) {
  let userId = a.user_id;
  if (!userId) { // the account may have registered before it was linked: find the login by email
    for (let page = 1; page <= 10 && !userId; page++) {
      const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      userId = data?.users.find((u) => (u.email ?? "").toLowerCase() === a.email.toLowerCase())?.id ?? null;
      if (!data || data.users.length < 200) break;
    }
    if (userId) await admin.from("agency_accounts").update({ user_id: userId }).eq("id", a.id).is("user_id", null);
  }
  if (!userId) return;
  const { data } = await admin.auth.admin.getUserById(userId), u = data.user;
  if (!u) return;
  const role = (u.app_metadata as { role?: string } | undefined)?.role;
  if (role === "admin") return;
  const asked = (u.user_metadata as { role?: string } | undefined)?.role;
  await admin.auth.admin.updateUserById(userId, { app_metadata: { role: grant ? (asked && PARTNER.has(asked) ? asked : "agency") : "pending_approval" } });
}

/** Admin only: approve / reject / suspend / reactivate an agency, set its individual offer %, or set the default offer %. */
export async function PATCH(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const parsed = patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  const b = parsed.data;
  if (b.action === "default") {
    const { error } = await g.admin.from("agency_settings").upsert({ id: 1, default_offer_percent: b.percent, updated_at: new Date().toISOString() }, { onConflict: "id" });
    return error ? fail(500, `Couldn't save. ${SETUP}`) : NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  const { data: row, error: re } = await g.admin.from("agency_accounts").select(AGENCY_COLS).eq("id", b.id).maybeSingle();
  if (re || !row) return fail(404, "That agency no longer exists.");
  const a = row as AgencyRow;
  if (b.action === "offer") {
    const { error } = await g.admin.from("agency_accounts").update({ custom_offer_percent: b.percent }).eq("id", a.id);
    return error ? fail(500, "Couldn't save the offer.") : NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  const status = ({ approve: "approved", reactivate: "approved", reject: "rejected", suspend: "suspended" } as const)[b.action];
  if (b.action === "suspend" && a.status !== "approved") return fail(400, "Only an approved agency can be suspended.");
  const { error } = await g.admin.from("agency_accounts").update({ status, ...(status === "approved" ? { approved_at: new Date().toISOString() } : {}) }).eq("id", a.id);
  if (error) return fail(500, "Couldn't update the agency.");
  await syncRole(g.admin, a, status === "approved");
  return NextResponse.json({ ok: true, status }, { headers: NO_STORE });
}
