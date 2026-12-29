import { NextResponse } from "next/server";
import { z } from "zod";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { NO_STORE } from "@/lib/custom-templates-server";
import { PAYMENT_METHODS } from "@/lib/company-payment";
import { NP_ARTWORK_PATH, NP_PROOF_PATH, NP_CATEGORIES, NP_SETUP_HINT } from "@/lib/newspaper-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";

const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const text = (min: number, max: number, label: string) => z.string().trim().min(min, `${label} is required.`).max(max, `${label} is too long.`);
const body = z.object({
  akshayaCentreName: text(2, 120, "Centre name"),
  contactPhone: z.string().trim().transform((v) => v.replace(/[\s\-()]/g, "")).refine((v) => /^(\+?91)?[6-9]\d{9}$/.test(v), "Enter a valid 10-digit mobile number."),
  newspaperName: text(2, 80, "Newspaper"),
  edition: text(2, 80, "Edition"),
  adCategory: z.enum(NP_CATEGORIES, { message: "Choose a valid ad category." }),
  publishDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a publish date.").refine((d) => !Number.isNaN(Date.parse(d)) && d >= istToday(), "The publish date can't be in the past."),
  adMatter: text(5, 5000, "Ad matter"),
  /** Storage path returned by /api/newspaper-requests/upload-url (the server turns it into the public URL). */
  artworkPath: z.string().regex(NP_ARTWORK_PATH, "Invalid artwork file.").optional(),
  paymentAmount: z.number({ message: "Enter the amount paid." }).finite().positive("Enter the amount paid.").max(10_000_000),
  paymentMethod: z.enum(PAYMENT_METHODS, { message: "Choose a payment method." }),
  transactionRef: z.string().trim().min(6, "Enter the UTR / transaction reference ID.").max(40, "The reference ID is too long.").regex(/^[A-Za-z0-9\-_/]+$/, "The reference ID can only have letters, numbers, - _ /"),
  paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(Date.parse(d)) && d <= istToday(), "The payment date can't be in the future.").optional(),
  /** Storage path of the screenshot / receipt from /api/newspaper-requests/upload-url (purpose "payment"). */
  paymentScreenshotPath: z.string({ message: "Upload the payment screenshot or receipt." }).regex(NP_PROOF_PATH, "Upload the payment screenshot or receipt."),
  estimatedAmount: z.number().finite().min(0).max(10_000_000).optional(),
});

/** An approved Akshaya centre submits a newspaper ad request. It is saved as 'pending' for an admin to review. */
export async function POST(req: Request) {
  // Same-origin check (this is a cookie-authenticated write).
  const origin = req.headers.get("origin"), host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin && host) { let ok = false; try { ok = new URL(origin).host === host; } catch { /* malformed */ } if (!ok) return NextResponse.json({ error: "Forbidden origin." }, { status: 403, headers: NO_STORE }); }

  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in as an Akshaya centre." }, { status: 401, headers: NO_STORE });
  if ((user.app_metadata as { role?: string } | undefined)?.role !== "akshaya") return NextResponse.json({ error: "Only approved Akshaya centres can submit newspaper ad requests." }, { status: 403, headers: NO_STORE });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400, headers: NO_STORE });
  const d = parsed.data;

  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY isn't set on the server." }, { status: 503, headers: NO_STORE });

  const artwork_url = d.artworkPath ? admin.storage.from(TEMPLATE_BUCKET).getPublicUrl(d.artworkPath).data.publicUrl : null;
  const payment_screenshot_url = admin.storage.from(TEMPLATE_BUCKET).getPublicUrl(d.paymentScreenshotPath).data.publicUrl;
  const { data, error } = await admin.from("newspaper_ad_requests").insert({
    submitted_by_user_id: user.id, // always from the verified session, never from the request body
    akshaya_centre_name: d.akshayaCentreName, contact_phone: d.contactPhone, newspaper_name: d.newspaperName, edition: d.edition,
    ad_category: d.adCategory, publish_date: d.publishDate, ad_matter: d.adMatter, artwork_url, estimated_amount: d.estimatedAmount ?? null, status: "pending",
    payment_amount: d.paymentAmount, payment_method: d.paymentMethod, transaction_ref: d.transactionRef, payment_date: d.paymentDate ?? null, payment_screenshot_url, payment_status: "pending_verification",
  }).select("id, status, created_at").single();
  if (error || !data) {
    console.error("[newspaper-requests POST]", error?.message);
    return NextResponse.json({ error: `Couldn't save the request. ${NP_SETUP_HINT}` }, { status: 502, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true, request: data }, { status: 201, headers: NO_STORE });
}
