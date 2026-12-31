/** Shared shape of "My orders": the bookings and newspaper requests that belong to the signed-in account, with a plain-language status. */
export type OrderBucket = "active" | "history";
export type OrderTone = "amber" | "blue" | "green" | "red" | "slate";
export interface Order {
	kind: "booking" | "request";
	/** Booking reference (INT-…) or request id. */
	id: string;
	/** What to show as the ID: the booking reference, or a short request code. */
	code: string;
	roNumber: string | null;
	publication: string;
	edition: string;
	releaseDates: string[];
	/** Net payable in ₹ (after any agency offer). */
	amount: number | null;
	status: string;
	tone: OrderTone;
	bucket: OrderBucket;
	note: string | null;
	createdAt: string;
	pdfUrl: string | null;
}
