import { NextResponse } from "next/server";
import { z } from "zod";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import { NP_SETUP_HINT, NP_TRANSITIONS, type NpPayStatus, type NpStatus } from "@/lib/newspaper-requests";

export const dynamic = "force-dynamic";
const note = z.string().trim().max(1000, "The note can be up to 1000 characters.");
/** Exactly one action per call: an ad decision (status) or a payment decision (payment_status). */
const patch = z.object({ status: z.enum(["approved", "rejected", "published"]).optional(), admin_note: note.optional(), payment_status: z.enum(["verified", "rejected"]).optional(), payment_note: note.optional() })
  .refine((v) => (v.status === undefined) !== (v.payment_status === undefined), { message: "Send either an ad status or a payment status." })
  .refine((v) => v.status !== "rejected" || !!v.admin_note, { message: "Give a reason when rejecting a request.", path: ["admin_note"] })
  .refine((v) => v.payment_status !== "rejected" || !!v.payment_note, { message: "Give a reason when rejecting a payment.", path: ["payment_note"] });

/** Admin only: verify / reject the payment proof, or approve / reject / publish the request. Approving or publishing needs a verified payment. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await adminGate(req);
  if ("error" in g) return g.error;
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid request id." }, { status: 400, headers: NO_STORE });
  const parsed = patch.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400, headers: NO_STORE });
  const { status, admin_note, payment_status, payment_note } = parsed.data;

  const cur = await g.admin.from("newspaper_ad_requests").select("status, payment_status").eq("id", id).maybeSingle();
  if (cur.error) { console.error("[admin/newspaper-requests PATCH]", cur.error.message); return NextResponse.json({ error: `Couldn't read the request. ${NP_SETUP_HINT}` }, { status: 502, headers: NO_STORE }); }
  if (!cur.data) return NextResponse.json({ error: "Request not found." }, { status: 404, headers: NO_STORE });
  const from = cur.data.status as NpStatus, payFrom = cur.data.payment_status as NpPayStatus;

  let update: Record<string, unknown>, guard: "status" | "payment_status", guardVal: string;
  if (payment_status) {
    if (payment_status === payFrom) return NextResponse.json({ error: `The payment is already ${payment_status}.` }, { status: 409, headers: NO_STORE });
    if (from === "published") return NextResponse.json({ error: "A published request's payment can't be changed." }, { status: 409, headers: NO_STORE });
    update = payment_status === "verified"
      ? { payment_status, payment_verified_at: new Date().toISOString(), payment_note: payment_note || null }
      : { payment_status, payment_verified_at: null, payment_note };
    guard = "payment_status"; guardVal = payFrom;
  } else {
    if (!NP_TRANSITIONS[from]?.includes(status!)) return NextResponse.json({ error: `A ${from} request can't be marked ${status}.` }, { status: 409, headers: NO_STORE });
    if ((status === "approved" || status === "published") && payFrom !== "verified") return NextResponse.json({ error: "Verify the payment before approving or publishing this request." }, { status: 409, headers: NO_STORE });
    update = { status, ...(admin_note !== undefined ? { admin_note: admin_note || null } : {}) };
    guard = "status"; guardVal = from;
  }

  // The guard makes a concurrent change fail instead of silently overwriting it.
  const upd = await g.admin.from("newspaper_ad_requests").update(update).eq("id", id).eq(guard, guardVal).select("*").maybeSingle();
  if (upd.error) { console.error("[admin/newspaper-requests PATCH]", upd.error.message); return NextResponse.json({ error: "Couldn't update the request." }, { status: 502, headers: NO_STORE }); }
  if (!upd.data) return NextResponse.json({ error: "Someone else just changed this request. Refresh and try again." }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ request: upd.data }, { headers: NO_STORE });
}
