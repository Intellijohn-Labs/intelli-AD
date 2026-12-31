/** Manual (UPI / bank transfer) payment proof for a /book booking. Stored in bookings.customer_details.manualPayment (written by the server only). */
export const MP_PROOF_PATH = /^booking-payments\/[0-9a-f-]{36}\.(png|jpg|webp|pdf)$/;
export const MP_PROOF_MAX_BYTES = 5 * 1024 * 1024;
export const MP_REF_RE = /^[A-Za-z0-9\-_/]{6,40}$/;
export type MpStatus = "pending_verification" | "verified" | "rejected";
export const MP_LABEL: Record<MpStatus, string> = { pending_verification: "Verification pending", verified: "Payment verified", rejected: "Payment rejected" };

export interface ManualPayment {
	status: MpStatus;
	method: string;
	/** The amount the customer had to pay, computed on the server (booking total less the account's agency offer). */
	amount: number;
	utr: string;
	proofPath: string;
	proofUrl: string;
	submittedAt: string;
	submittedBy?: string;
	verifiedAt?: string;
	note?: string;
}
