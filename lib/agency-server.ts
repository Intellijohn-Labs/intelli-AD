import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import type { AgencyOffer, AgencyStatus } from "@/lib/agency-shared";

export interface AgencyRow { id: string; user_id: string | null; agency_name: string; contact_name: string; email: string; phone: string; district_or_place: string; status: AgencyStatus; custom_offer_percent: number | string | null; approved_at: string | null; created_at: string }
export const AGENCY_COLS = "id, user_id, agency_name, contact_name, email, phone, district_or_place, status, custom_offer_percent, approved_at, created_at";

/** The global default offer %, or null when the agency tables aren't set up. */
export async function defaultOfferPercent(admin: SupabaseClient): Promise<number | null> {
  const { data, error } = await admin.from("agency_settings").select("default_offer_percent").eq("id", 1).maybeSingle();
  if (error) return null;
  return data ? Number((data as { default_offer_percent: number | string }).default_offer_percent) : 0;
}

/**
 * The agency account of a signed-in user: matched by user_id; if none, by normalised email, and then linked to the user for good (so a later
 * change of email can't orphan it). Null when the user has no agency record or the agency tables aren't set up.
 */
export async function agencyFor(admin: SupabaseClient, user: Pick<User, "id" | "email">): Promise<AgencyRow | null> {
  const byId = await admin.from("agency_accounts").select(AGENCY_COLS).eq("user_id", user.id).maybeSingle();
  if (byId.error) return null;
  if (byId.data) return byId.data as AgencyRow;
  const email = (user.email ?? "").trim().toLowerCase();
  if (!email) return null;
  const byMail = await admin.from("agency_accounts").select(AGENCY_COLS).ilike("email", email).is("user_id", null).maybeSingle();
  const row = byMail.data as AgencyRow | null;
  if (!row) return null;
  const { error } = await admin.from("agency_accounts").update({ user_id: user.id }).eq("id", row.id).is("user_id", null); // first login: link permanently
  return error ? row : { ...row, user_id: user.id };
}

/** The account's live offer: custom_offer_percent, else the default. Only an APPROVED agency gets one; everyone else is 0 %. */
export async function offerFor(admin: SupabaseClient, user: Pick<User, "id" | "email">): Promise<AgencyOffer> {
  const [row, def] = await Promise.all([agencyFor(admin, user), defaultOfferPercent(admin)]);
  if (!row) return { approved: false, status: null, offerPercent: 0, agencyName: "", agencyId: null };
  const approved = row.status === "approved";
  const pct = row.custom_offer_percent != null ? Number(row.custom_offer_percent) : def ?? 0;
  return { approved, status: row.status, offerPercent: approved ? pct : 0, agencyName: row.agency_name, agencyId: row.id };
}
