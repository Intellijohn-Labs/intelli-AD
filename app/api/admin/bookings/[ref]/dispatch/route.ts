import { NextResponse } from "next/server";
import { z } from "zod";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import type { Dispatch } from "@/lib/dispatch";

export const dynamic = "force-dynamic";
const patch = z.object({ action: z.enum(["send", "undo"]), reference: z.string().trim().max(120).optional(), note: z.string().trim().max(1000).optional() });

/**
 * Admin only: mark a CONFIRMED booking as sent to the newspaper (customer_details.dispatch), or undo it. The customer's Orders drawer and order timeline
 * read this: confirmed bookings show "Creative proofing" until it is set, then "Scheduled for print". The `status` column itself is left alone
 * (it only ever holds pending_payment / confirmed), so no database constraint can reject the update.
 */
export async function PATCH(req: Request, ctx: { params: Promise<{ ref: string }> }) {
	const g = await adminGate(req);
	if ("error" in g) return g.error;
	const { ref } = await ctx.params;
	if (!/^INT-\d{4}-\d{6}$/.test(ref)) return NextResponse.json({ error: "Bad booking reference." }, { status: 400, headers: NO_STORE });
	const parsed = patch.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400, headers: NO_STORE });
	const cur = await g.admin.from("bookings").select("status, customer_details").eq("booking_ref", ref).maybeSingle();
	if (cur.error || !cur.data) return NextResponse.json({ error: cur.error ? "Couldn't read the booking." : "Booking not found." }, { status: cur.error ? 502 : 404, headers: NO_STORE });
	if (cur.data.status !== "confirmed") return NextResponse.json({ error: "Only a confirmed (paid / verified) booking can be sent to the newspaper." }, { status: 409, headers: NO_STORE });
	const details = { ...((cur.data.customer_details ?? {}) as Record<string, unknown>) };
	if (parsed.data.action === "send") {
		const d: Dispatch = { sentAt: new Date().toISOString(), reference: parsed.data.reference || undefined, note: parsed.data.note || undefined, by: g.user.email ?? undefined };
		details.dispatch = d;
	} else delete details.dispatch;
	const { data: updated, error } = await g.admin.from("bookings").update({ customer_details: details }).eq("booking_ref", ref).eq("status", "confirmed").select("booking_ref");
	if (error) { console.error("[admin/bookings dispatch]", error.message); return NextResponse.json({ error: "Couldn't update the booking." }, { status: 502, headers: NO_STORE }); }
	if (!updated?.length) return NextResponse.json({ error: "The booking changed. Refresh and try again." }, { status: 409, headers: NO_STORE });
	return NextResponse.json({ ok: true, sent: parsed.data.action === "send" }, { headers: NO_STORE });
}
