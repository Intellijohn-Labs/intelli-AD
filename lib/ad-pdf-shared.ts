/** Where generated Release Order / Ad Content PDFs live (same public template bucket as artwork and payment proofs). */
export const AD_PDF_BOOKING_PATH = /^booking-pdfs\/[0-9a-f-]{36}\.pdf$/;
export const AD_PDF_MAX_BYTES = 8 * 1024 * 1024;
/** A newspaper request's PDF has a fixed name, so the admin list can find it without a database column. */
export const requestPdfPath = (id: string) => `newspaper-requests/pdfs/${id}.pdf`;
export interface AdPdfRef { path: string; url: string; createdAt: string }
