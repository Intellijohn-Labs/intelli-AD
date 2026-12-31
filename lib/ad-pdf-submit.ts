import type { AdPdfData } from "@/lib/ad-pdf";
import { buildAdPdf } from "@/lib/ad-pdf";
import { AD_PDF_MAX_BYTES } from "@/lib/ad-pdf-shared";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { createClient } from "@/lib/supabase/client";

/** Builds the PDF in the browser and uploads it through a signed URL. Returns the storage path, or null on any problem. */
async function buildAndUpload(target: { kind: "booking" | "request"; ref: string }, data: AdPdfData): Promise<string | null> {
	const blob = await buildAdPdf(data);
	if (blob.size > AD_PDF_MAX_BYTES) return null;
	const r = await fetch("/api/ad-pdf/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: target.kind, ref: target.ref }) });
	const j = await r.json().catch(() => ({}));
	if (!r.ok) return null;
	const sb = createClient();
	if (!sb) return null;
	const up = await sb.storage.from(TEMPLATE_BUCKET).uploadToSignedUrl(j.path, j.token, blob, { contentType: "application/pdf" });
	return up.error ? null : (j.path as string);
}

/**
 * Generates the Release Order / Ad Content PDF, uploads it to Storage and (for bookings) records it on the booking row.
 * For bookings it ALSO always stamps the booking with the signed-in account and its RO number ("My orders" needs that), even when the PDF itself fails.
 * Best effort: it never throws, because a PDF problem must not undo a booking or request that was already saved. Returns true when the PDF was stored.
 */
export async function submitAdPdf(target: { kind: "booking" | "request"; ref: string; roNumber?: string }, data: AdPdfData): Promise<boolean> {
	let path: string | null = null;
	try { path = await buildAndUpload(target, data); } catch (e) { console.error("[ad-pdf]", e); }
	if (target.kind === "booking") {
		try { await fetch("/api/ad-pdf/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingRef: target.ref, path: path ?? undefined, roNumber: target.roNumber }) }); } catch { /* retried never; the booking is still saved */ }
	}
	return !!path;
}
