import { NextResponse } from "next/server";
import { z } from "zod";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import { walletApply } from "@/lib/wallet";

export const dynamic = "force-dynamic";
const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: NO_STORE });
interface Row { userId: string; email: string; balancePaise: number; updatedAt: string | null }

/** Admin only: wallets. ?q=email searches users by email (first 1,000 accounts); without q it lists the most recently active wallets. */
export async function GET(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);
  let rows: Row[] = [];
  if (q) {
    const found: { id: string; email: string }[] = [];
    for (let page = 1; page <= 5 && found.length < 50; page++) {
      const { data, error } = await g.admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) return fail(500, "Couldn't search users.");
      for (const u of data.users) if ((u.email ?? "").toLowerCase().includes(q) || u.id === q) found.push({ id: u.id, email: u.email ?? "" });
      if (data.users.length < 200) break;
    }
    const ids = found.slice(0, 50).map((f) => f.id);
    const { data: ws, error: we } = ids.length ? await g.admin.from("user_wallets").select("user_id, balance_paise, updated_at").in("user_id", ids) : { data: [], error: null };
    if (we) return fail(503, "Wallets aren't set up yet. Run supabase/wallet.sql.");
    const byId = new Map(((ws ?? []) as { user_id: string; balance_paise: number | string; updated_at: string }[]).map((w) => [w.user_id, w]));
    rows = found.slice(0, 50).map((f) => ({ userId: f.id, email: f.email, balancePaise: Number(byId.get(f.id)?.balance_paise ?? 0), updatedAt: byId.get(f.id)?.updated_at ?? null }));
  } else {
    const { data, error } = await g.admin.from("user_wallets").select("user_id, balance_paise, updated_at").order("updated_at", { ascending: false }).limit(50);
    if (error) return fail(503, "Wallets aren't set up yet. Run supabase/wallet.sql.");
    const ws = (data ?? []) as { user_id: string; balance_paise: number | string; updated_at: string }[];
    const users = await Promise.all(ws.map((w) => g.admin.auth.admin.getUserById(w.user_id).then((r) => r.data.user?.email ?? "").catch(() => "")));
    rows = ws.map((w, i) => ({ userId: w.user_id, email: users[i], balancePaise: Number(w.balance_paise), updatedAt: w.updated_at }));
  }
  return NextResponse.json({ wallets: rows }, { headers: NO_STORE });
}

const adjust = z.object({ userId: z.string().uuid().optional(), email: z.string().trim().email().optional(), amountRupees: z.number().refine((n) => n !== 0 && Math.abs(n) <= 100000, "Enter a non-zero amount up to ₹1,00,000."), note: z.string().trim().min(3, "Add a short note.").max(200) }).refine((v) => v.userId || v.email, "Pick a user or enter an email.");

/** Admin only: credit (positive) or debit (negative) a wallet by hand. Debits can't take the balance below zero. */
export async function POST(req: Request) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const parsed = adjust.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  let userId = parsed.data.userId ?? "";
  if (!userId) {
    const email = parsed.data.email!.toLowerCase();
    for (let page = 1; page <= 10 && !userId; page++) {
      const { data, error } = await g.admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) return fail(500, "Couldn't look the user up.");
      userId = data.users.find((u) => (u.email ?? "").toLowerCase() === email)?.id ?? "";
      if (data.users.length < 200) break;
    }
    if (!userId) return fail(404, "No account with that email.");
  }
  const amount = Math.round(Math.abs(parsed.data.amountRupees) * 100);
  const r = await walletApply(g.admin, userId, parsed.data.amountRupees > 0 ? "credit" : "debit", amount, "admin_adjustment", `adm-${crypto.randomUUID()}`, `Admin: ${parsed.data.note}`);
  if (r.code === "insufficient_funds") return fail(400, `That would take the balance below zero (current balance ₹${(r.balancePaise / 100).toLocaleString("en-IN")}).`);
  if (!r.ok) return fail(503, "Couldn't adjust the wallet. Run supabase/wallet.sql in the Supabase SQL editor.");
  return NextResponse.json({ balancePaise: r.balancePaise, userId }, { headers: NO_STORE });
}
