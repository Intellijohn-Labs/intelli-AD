import "server-only";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { COMPANY } from "@/lib/company";
import { defaultOfferPercent, offerFor } from "@/lib/agency-server";
import type { AssistantSnapshot, RateHighlight } from "@/lib/assistant-shared";
import { builtInPremium, studioPricing } from "@/lib/studio-pricing";
import { isPseudoTemplate, TEMPLATES } from "@/lib/wedding";
import { unlockedTemplateIds, walletBalance } from "@/lib/wallet";

const settle = async <T,>(p: PromiseLike<T>, d: T): Promise<T> => { try { return await p; } catch { return d; } };

/** Reads everything Robo may quote straight from the database. Each section degrades to null on its own if its table is missing or fails. */
export async function loadSnapshot(admin: SupabaseClient | null, user: Pick<User, "id" | "email"> | null): Promise<AssistantSnapshot> {
  const snap: AssistantSnapshot = { pricing: null, templates: null, rates: null, agencyDefaultPercent: null, contact: { phone: COMPANY.phones[0].display, email: COMPANY.email }, user: null, at: Date.now() };
  if (!admin) return snap;
  // Optional admin override of the support contact (app_settings key "support_contact": {phone, email}); defaults to the company details.
  const sc = await settle(Promise.resolve(admin.from("app_settings").select("value").eq("key", "support_contact").maybeSingle()).then((r) => r.data?.value as { phone?: unknown; email?: unknown } | null), null);
  if (sc && typeof sc.phone === "string" && sc.phone.replace(/\D/g, "").length >= 10) snap.contact.phone = sc.phone.trim().slice(0, 24);
  if (sc && typeof sc.email === "string" && /^\S+@\S+$/.test(sc.email)) snap.contact.email = sc.email.trim().slice(0, 80);
  const pr = await settle(studioPricing(admin), null);
  const pricing = pr && pr.configured ? { imagePaise: pr.imagePaise, videoPaise: pr.videoPaise, unlockPaise: pr.defaultUnlockPaise } : null;
  snap.pricing = pricing;
  const [tpl, custom, rates, agencyDef, userPart] = await Promise.all([
    pricing ? settle(builtInPremium(admin, TEMPLATES.filter((t) => !isPseudoTemplate(t.id)).map((t) => ({ id: t.id, premium: t.premium })), { imagePaise: pricing.imagePaise, videoPaise: pricing.videoPaise, defaultUnlockPaise: pricing.unlockPaise }), null) : Promise.resolve(null),
    settle(Promise.resolve(admin.from("custom_templates").select("title, premium, unlock_price_paise").eq("is_active", true).limit(500)).then((r) => (r.error ? null : (r.data as { title: string; premium: boolean | null; unlock_price_paise: number | null }[]))), null),
    settle(Promise.resolve(admin.from("publication_rates").select("newspaper_name, edition, ad_type, base_rate, sq_cm_rate").limit(3000)).then((r) => (r.error ? null : (r.data as { newspaper_name: string; edition: string; ad_type: string; base_rate: number | null; sq_cm_rate: number | null }[]))), null),
    settle(defaultOfferPercent(admin), null),
    user ? Promise.all([settle(walletBalance(admin, user.id), null), settle(unlockedTemplateIds(admin, user.id), [] as string[]), settle(offerFor(admin, user), null)]) : Promise.resolve(null),
  ]);
  if (tpl) {
    const builtIn = TEMPLATES.filter((t) => !isPseudoTemplate(t.id));
    const list = builtIn.filter((t) => t.id in tpl).map((t) => ({ name: t.name, pricePaise: tpl[t.id] }));
    const cust = (custom ?? []).filter((t) => t.premium && ((t.unlock_price_paise ?? pricing!.unlockPaise) > 0)).map((t) => ({ name: t.title, pricePaise: t.unlock_price_paise ?? pricing!.unlockPaise }));
    const total = builtIn.length + (custom?.length ?? 0), premium = list.length + cust.length;
    snap.templates = { free: total - premium, premium, premiumList: [...list, ...cust].slice(0, 30) };
  }
  if (rates) {
    const by = new Map<string, { eds: Set<string>; cls: number | null; disp: number | null }>();
    for (const r of rates) {
      const e = by.get(r.newspaper_name) ?? { eds: new Set<string>(), cls: null, disp: null };
      if (r.edition && r.edition !== "all") e.eds.add(r.edition);
      if (r.base_rate && r.base_rate > 0 && r.ad_type === "classified-text") e.cls = e.cls === null ? r.base_rate : Math.min(e.cls, r.base_rate);
      if (r.sq_cm_rate && r.sq_cm_rate > 0 && /display/.test(r.ad_type)) e.disp = e.disp === null ? r.sq_cm_rate : Math.min(e.disp, r.sq_cm_rate);
      by.set(r.newspaper_name, e);
    }
    snap.rates = [...by.entries()].slice(0, 40).map(([paper, e]): RateHighlight => ({ paper, editions: e.eds.size, classifiedFromRs: e.cls, displayPerSqCmRs: e.disp }));
  }
  snap.agencyDefaultPercent = agencyDef;
  if (userPart) { const [bal, ids, off] = userPart; snap.user = { balancePaise: bal, unlockedCount: ids.length, agency: off && off.status ? { status: off.status, offerPercent: off.offerPercent } : null }; }
  return snap;
}
