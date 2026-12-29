import { NextResponse } from "next/server";
import { z } from "zod";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { NO_STORE } from "@/lib/custom-templates-server";
import { NP_ARTWORK_MAX_BYTES, NP_ARTWORK_TYPES, NP_PROOF_MAX_BYTES } from "@/lib/newspaper-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const body = z.object({ contentType: z.string().refine((t) => t in NP_ARTWORK_TYPES, "Attach a PNG, JPG, WEBP or PDF."), size: z.number().int().positive().max(NP_ARTWORK_MAX_BYTES, "Files can be up to 10 MB."), /** "payment": the payment screenshot / receipt (up to 5 MB). */ purpose: z.enum(["artwork", "payment"]).default("artwork") })
  .refine((v) => v.purpose !== "payment" || v.size <= NP_PROOF_MAX_BYTES, { message: "The payment proof can be up to 5 MB." });

/** Akshaya centres only: a one-time signed upload URL for ad artwork (newspaper-requests/ in the public template bucket). */
export async function POST(req: Request) {
  const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return NextResponse.json({ error: "Forbidden origin." }, { status: 403, headers: NO_STORE }); }
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in as an Akshaya centre." }, { status: 401, headers: NO_STORE });
  if ((user.app_metadata as { role?: string } | undefined)?.role !== "akshaya") return NextResponse.json({ error: "Not authorised." }, { status: 403, headers: NO_STORE });
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400, headers: NO_STORE });
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY isn't set on the server." }, { status: 503, headers: NO_STORE });
  const path = `newspaper-requests/${parsed.data.purpose === "payment" ? "payments/" : ""}${crypto.randomUUID()}.${NP_ARTWORK_TYPES[parsed.data.contentType]}`;
  const { data, error } = await admin.storage.from(TEMPLATE_BUCKET).createSignedUploadUrl(path);
  if (error || !data) { console.error("[newspaper-requests/upload-url]", error?.message); return NextResponse.json({ error: "Couldn't prepare the upload." }, { status: 502, headers: NO_STORE }); }
  return NextResponse.json({ path, token: data.token }, { headers: NO_STORE });
}
