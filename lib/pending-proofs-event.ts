/** Fired (detail = new count) by the Bookings page so the admin header badge updates at once. */
export const PROOF_COUNT_EVENT = "admin:proof-pending";

/** Client only: re-reads the pending-proof count and tells the header badge. */
export async function syncProofCount(): Promise<void> {
	try {
		const r = await fetch("/api/admin/bookings/pending-proofs", { cache: "no-store" });
		if (r.ok) window.dispatchEvent(new CustomEvent(PROOF_COUNT_EVENT, { detail: (await r.json()).count }));
	} catch { /* keep the last count */ }
}
