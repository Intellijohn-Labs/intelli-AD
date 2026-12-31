import { NextResponse } from "next/server";
import { getNewspaper } from "@/data/newspapers";
import type { AdPdfRef } from "@/lib/ad-pdf-shared";
import { requestPdfPath } from "@/lib/ad-pdf-shared";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { NO_STORE } from "@/lib/custom-templates-server";
import type { Dispatch } from "@/lib/dispatch";
import type { ManualPayment } from "@/lib/manual-payment";
import type { Order } from "@/lib/orders";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/supabase/session";

export const dynamic = "force-dynamic";
const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

interface BookingRow { booking_ref: string; created_at: string; publication: string; editions: Record<string, string[]> | null; release_date: string | null; insertion_dates: string[] | null; status: string; pricing: { total?: number } | null; customer_details: (Record<string, unknown> & { manualPayment?: ManualPayment; adPdf?: AdPdfRef; roNumber?: string; dispatch?: Dispatch; agencyOffer?: { net?: number } }) | null }
interface RequestRow { id: string; created_at: string; newspaper_name: string; edition: string; publish_date: string; status: string; payment_status: string; payment_amount: number | string; payment_note: string | null; admin_note: string | null }

/**
 * The signed-in account's own orders. A booking belongs to the account when it was stamped with this user id (customer_details.userId, set when the booking was
 * created), when this user submitted its payment proof, or when the checkout e-mail is this account's e-mail. Newspaper requests match on submitted_by_user_id.
 */
export async function GET() {
	const user = await getSessionUser(), admin = createAdminClient();
	if (!user) return NextResponse.json({ orders: [] }, { headers: NO_STORE });
	if (!admin) return NextResponse.json({ orders: [], error: "Orders aren't available right now." }, { headers: NO_STORE });
	const email = (user.email ?? "").trim().toLowerCase();
	const clauses = [`customer_details->>userId.eq.${user.id}`, `customer_details->manualPayment->>submittedBy.eq.${user.id}`];
	if (/^[^\s,()*%]+@[^\s,()*%]+$/.test(email)) clauses.push(`customer_details->>email.ilike.${email.replace(/[_\\]/g, (c) => `\\${c}`)}`);
	const [bk, rq] = await Promise.all([
		admin.from("bookings").select("booking_ref, created_at, publication, editions, release_date, insertion_dates, status, pricing, customer_details").or(clauses.join(",")).order("created_at", { ascending: false }).limit(60),
		admin.from("newspaper_ad_requests").select("id, created_at, newspaper_name, edition, publish_date, status, payment_status, payment_amount, payment_note, admin_note").eq("submitted_by_user_id", user.id).order("created_at", { ascending: false }).limit(60).then((r) => r, () => ({ data: null, error: { message: "no table" } })),
	]);
	const today = istToday(), orders: Order[] = [];

	for (const b of (bk.data ?? []) as unknown as BookingRow[]) {
		const cd = b.customer_details ?? {}, mp = cd.manualPayment, dates = b.insertion_dates?.length ? b.insertion_dates : b.release_date ? [b.release_date] : [];
		const edition = Object.entries(b.editions ?? {}).flatMap(([paper, ids]) => { const p = getNewspaper(paper); return ids.map((id) => p?.editions.find((e) => e.id === id)?.name ?? id); }).join(", ");
		let status: string, tone: Order["tone"], bucket: Order["bucket"], note: string | null = null;
		if (b.status === "confirmed") {
			const past = dates.length > 0 && dates.every((d) => d < today);
			[status, tone, bucket] = past ? ["Published", "green", "history"] : cd.dispatch ? ["Scheduled for print", "blue", "active"] : ["Creative proofing", "blue", "active"];
		} else if (mp?.status === "pending_verification") [status, tone, bucket] = ["Verifying", "amber", "active"];
		else if (mp?.status === "rejected") { [status, tone, bucket] = ["Rejected", "red", "history"]; note = mp.note ?? null; }
		else [status, tone, bucket] = ["Payment pending", "amber", "active"];
		orders.push({
			kind: "booking", id: b.booking_ref, code: b.booking_ref, roNumber: typeof cd.roNumber === "string" ? cd.roNumber : null, publication: b.publication, edition, releaseDates: dates,
			amount: Number(cd.agencyOffer?.net ?? mp?.amount ?? b.pricing?.total ?? 0) || null, status, tone, bucket, note, createdAt: b.created_at, pdfUrl: cd.adPdf?.url ?? null,
		});
	}

	if (!rq.error) {
		// One folder listing tells which requests have a PDF (the file name is the request id).
		const pdfs = new Set<string>();
		try { const l = await admin.storage.from(TEMPLATE_BUCKET).list("newspaper-requests/pdfs", { limit: 1000 }); for (const f of l.data ?? []) pdfs.add(f.name); } catch { /* no PDFs */ }
		for (const r of (rq.data ?? []) as unknown as RequestRow[]) {
			let status: string, tone: Order["tone"], bucket: Order["bucket"], note: string | null = null;
			if (r.status === "rejected") [status, tone, bucket, note] = ["Rejected", "red", "history", r.admin_note];
			else if (r.payment_status === "rejected") [status, tone, bucket, note] = ["Rejected", "red", "history", r.payment_note];
			else if (r.status === "published") [status, tone, bucket] = ["Published", "green", "history"];
			else if (r.status === "approved") [status, tone, bucket] = ["Approved", "blue", "active"];
			else if (r.payment_status === "pending_verification") [status, tone, bucket] = ["Verifying", "amber", "active"];
			else [status, tone, bucket] = ["Pending review", "amber", "active"];
			orders.push({
				kind: "request", id: r.id, code: `REQ-${r.id.slice(0, 8).toUpperCase()}`, roNumber: null, publication: r.newspaper_name, edition: r.edition, releaseDates: [r.publish_date],
				amount: Number(r.payment_amount) || null, status, tone, bucket, note, createdAt: r.created_at,
				pdfUrl: pdfs.has(`${r.id}.pdf`) ? admin.storage.from(TEMPLATE_BUCKET).getPublicUrl(requestPdfPath(r.id)).data.publicUrl : null,
			});
		}
	}
	orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	return NextResponse.json({ orders }, { headers: NO_STORE });
}
