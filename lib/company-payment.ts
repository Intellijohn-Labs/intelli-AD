/**
 * The company's payment details shown to Akshaya centres before they submit a request. These are PUBLIC by design
 * (shown on screen), so they live in NEXT_PUBLIC_ variables; set them in .env.local and in the Vercel project settings.
 * Anything left empty is simply hidden. NEXT_PUBLIC_PAY_QR_URL is an image URL (e.g. a file in /public or a Storage URL).
 */
export const COMPANY_PAYMENT = {
  accountName: process.env.NEXT_PUBLIC_PAY_ACCOUNT_NAME ?? "",
  accountNumber: process.env.NEXT_PUBLIC_PAY_ACCOUNT_NUMBER ?? "",
  ifsc: process.env.NEXT_PUBLIC_PAY_IFSC ?? "",
  bankName: process.env.NEXT_PUBLIC_PAY_BANK_NAME ?? "",
  upiId: process.env.NEXT_PUBLIC_PAY_UPI_ID ?? "",
  qrUrl: process.env.NEXT_PUBLIC_PAY_QR_URL ?? "",
};
export const PAYMENT_METHODS = ["UPI", "Bank Transfer / NEFT / IMPS"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
