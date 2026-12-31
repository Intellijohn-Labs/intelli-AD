/** Shared model for Akshaya newspaper ad requests (used by the API routes and the admin page). */
export const NP_STATUSES = ["pending", "approved", "rejected", "published"] as const;
export type NpStatus = (typeof NP_STATUSES)[number];
export const NP_CATEGORIES = ["Classified", "Display", "Obituary", "Notice"] as const;

/** Artwork attached by the centre: images or a PDF, stored under newspaper-requests/ in the public template bucket. */
export const NP_ARTWORK_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "application/pdf": "pdf" };
export const NP_ARTWORK_MAX_BYTES = 10 * 1024 * 1024;
/** Payment proof (screenshot / receipt): JPG, PNG, WebP or PDF up to 5 MB, under newspaper-requests/payments/. */
export const NP_PROOF_MAX_BYTES = 5 * 1024 * 1024;
export const NP_PROOF_PATH = /^newspaper-requests\/payments\/[0-9a-f-]{36}\.(png|jpg|webp|pdf)$/;
export const NP_PAY_STATUSES = ["pending_verification", "verified", "rejected"] as const;
export type NpPayStatus = (typeof NP_PAY_STATUSES)[number];
export const NP_PAY_LABEL: Record<NpPayStatus, string> = { pending_verification: "Pending Verification", verified: "Verified", rejected: "Rejected" };
export const NP_ARTWORK_PATH = /^newspaper-requests\/[0-9a-f-]{36}\.(png|jpg|webp|pdf)$/;
export const NP_SETUP_HINT = "Run supabase/migrations/20261229_newspaper_ad_requests.sql in the Supabase SQL editor.";

export interface NewspaperRequest {
  id: string;
  submitted_by_user_id: string;
  akshaya_centre_name: string;
  contact_phone: string;
  newspaper_name: string;
  edition: string;
  ad_category: string;
  publish_date: string;
  ad_matter: string;
  artwork_url: string | null;
  estimated_amount: number | null;
  payment_amount: number;
  payment_method: string | null;
  transaction_ref: string;
  payment_date: string | null;
  payment_screenshot_url: string;
  payment_status: NpPayStatus;
  payment_verified_at: string | null;
  payment_note: string | null;
  /** The generated Release Order / Ad Content PDF, when there is one (added by the admin list API). */
  ad_pdf_url?: string | null;
  status: NpStatus;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

/** Allowed admin moves. Published is final; a rejected request can be reconsidered. */
export const NP_TRANSITIONS: Record<NpStatus, NpStatus[]> = {
  pending: ["approved", "rejected"],
  approved: ["published", "rejected"],
  rejected: ["approved"],
  published: [],
};

export const NP_COUNT_EVENT = "admin:np-pending";
