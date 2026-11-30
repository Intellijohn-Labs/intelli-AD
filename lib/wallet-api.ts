import "server-only";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const NO_STORE = { "Cache-Control": "no-store" };
export const fail = (status: number, error: string, extra: Record<string, unknown> = {}) => NextResponse.json({ error, ...extra }, { status, headers: NO_STORE });

/** The signed-in user + the service-role client, or the error response to send. Same-origin only for state-changing calls. */
export async function walletGate(req: Request, write = false) {
  if (write) {
    const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return { error: fail(403, "Forbidden origin.") }; }
  }
  const user = await getSessionUser();
  if (!user) return { error: fail(401, "Sign in to use your wallet.") };
  const admin = createAdminClient();
  if (!admin) return { error: fail(503, "SUPABASE_SERVICE_ROLE_KEY isn't set on the server.") };
  return { user, admin };
}
export const SETUP = "Run supabase/wallet.sql in the Supabase SQL editor.";

const hits = new Map<string, number[]>();
/** Tiny in-memory limiter (per instance): `max` calls per `windowMs` per key. */
export function limited(key: string, max: number, windowMs: number) {
  const now = Date.now(), recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs); recent.push(now); hits.set(key, recent);
  return recent.length > max;
}
