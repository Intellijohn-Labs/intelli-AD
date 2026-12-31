"use client";

import { useEffect } from "react";
import { syncProofCount } from "@/lib/pending-proofs-event";

/** Refreshes the header badge when the Bookings page opens. */
export function ProofCountSync() {
	useEffect(() => { void syncProofCount(); }, []);
	return null;
}
