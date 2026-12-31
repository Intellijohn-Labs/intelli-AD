import { NextResponse } from "next/server";
import { z } from "zod";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import type { ManualPayment } from "@/lib/manual-payment";

export const dynamic = "force-dynamic";
const patch = z.object({ action: z.enum(["verify", "reject"]), note: z.string().trim().max(1000).optional() })
	.refine((v) => v.action !== "reject" || !!v.note, { message: "Give a reason when rejecting a payment.", path: ["note"] });

/** Admin only: verify (the booking becomes confirmed) or reject (it stays pending; the customer can resubmit) a manual payment proof. */
export async function PATCH(req: Request, ctx: { params: Promise<{ ref: string }> }) {
	const g = await adminGate(req);
	if ("error" in g) return g.error;
	const { ref } = await ctx.params;
	if (!/^INT-\d{4}-\d{6}$/.test(ref)) return NextResponse.json({ error: "Bad booking reference." }, { status: 400, headers: NO_STORE });
	const parsed = patch.safeParse(await req.json().catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid request." }, { status: 400, headers: NO_STORE });
	const cur = await g.admin.from("bookings").select("status, customer_details").eq("booking_ref", ref).maybeSingle();
	if (cur.error || !cur.data) return NextResponse.json({ error: cur.error ? "Couldn't read the booking." : "Booking not found." }, { status: cur.error ? 502 : 404, headers: NO_STORE });
	const details = (cur.data.customer_details ?? {}) as Record<string, unknown> & { manualPayment?: ManualPayment };
	const mp = details.manualPayment;
	if (!mp) return NextResponse.json({ error: "This booking has no payment proof." }, { status: 409, headers: NO_STORE });
	if (mp.status === "verified" || cur.data.status === "confirmed") return NextResponse.json({ error: "This payment is already verified." }, { status: 409, headers: NO_STORE });
	const verify = parsed.data.action === "verify";
	const next: ManualPayment = verify
		? { ...mp, status: "verified", verifiedAt: new Date().toISOString(), note: parsed.data.note || undefined }
		: { ...mp, status: "rejected", note: parsed.data.note };
	const { data: updated, error } = await g.admin.from("bookings")
		.update({ ...(verify ? { status: "confirmed" } : {}), customer_details: { ...details, manualPayment: next, ...(verify ? { paidWith: "manual", paymentRef: mp.utr } : {}) } })
		.eq("booking_ref", ref).eq("status", "pending_payment").select("booking_ref");
	if (!error && !updated?.length) return NextResponse.json({ error: "The booking changed while you were reviewing it. Refresh and try again." }, { status: 409, headers: NO_STORE });
	if (error) { console.error("[admin/bookings payment]", error.message); return NextResponse.json({ error: "Couldn't update the booking." }, { status: 502, headers: NO_STORE }); }
	return NextResponse.json({ ok: true, status: next.status }, { headers: NO_STORE });
}
