import type { AdPdfData } from "@/lib/ad-pdf";
import { buildAdPdf } from "@/lib/ad-pdf";
import { AD_PDF_MAX_BYTES } from "@/lib/ad-pdf-shared";
import { TEMPLATE_BUCKET } from "@/lib/custom-templates";
import { createClient } from "@/lib/supabase/client";

/**
 * Builds the PDF in the browser, uploads it to Storage through a signed URL and (for bookings) records it on the booking row.
 * Best effort: it never throws, because a PDF problem must not undo a booking or a request that was already saved. Returns true on success.
 */
export async function submitAdPdf(target: { kind: "booking" | "request"; ref: string }, data: AdPdfData): Promise<boolean> {
	try {
		const blob = await buildAdPdf(data);
		if (blob.size > AD_PDF_MAX_BYTES) return false;
		const r = await fetch("/api/ad-pdf/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(target) });
		const j = await r.json().catch(() => ({}));
		if (!r.ok) return false;
		const sb = createClient();
		if (!sb) return false;
		const up = await sb.storage.from(TEMPLATE_BUCKET).uploadToSignedUrl(j.path, j.token, blob, { contentType: "application/pdf" });
		if (up.error) return false;
		if (target.kind === "booking") {
			const l = await fetch("/api/ad-pdf/link", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookingRef: target.ref, path: j.path }) });
			if (!l.ok) return false;
		}
		return true;
	} catch (e) { console.error("[ad-pdf]", e); return false; }
}
