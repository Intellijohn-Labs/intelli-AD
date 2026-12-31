import { NextResponse } from "next/server";
import { adminGate, NO_STORE } from "@/lib/custom-templates-server";
import { countPendingProofs } from "@/lib/pending-proofs";

export const dynamic = "force-dynamic";

/** Admin only: how many bookings have a payment proof waiting for verification (drives the header badge). */
export async function GET(req: Request) {
	const g = await adminGate(req);
	if ("error" in g) return g.error;
	return NextResponse.json({ count: await countPendingProofs(g.admin) }, { headers: NO_STORE });
}
