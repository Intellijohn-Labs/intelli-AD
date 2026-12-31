"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Loader2, Lock } from "lucide-react";
import Link from "next/link";
import { useWallet } from "@/components/wallet/use-wallet";
import { formatPaise, notifyWalletChanged } from "@/lib/wallet-shared";
import { applyOffer, type AgencyOffer } from "@/lib/agency-shared";
import { useSwr } from "@/lib/swr-lite";
import { useRef, useState } from "react";
import { takeResubmitRef } from "@/lib/resubmit-proof";
import { emptyProof, ManualPaymentPanel, proofError, type ProofValue } from "./manual-payment-panel";
import { useForm, type Resolver } from "react-hook-form";
import { getAdType, getCategory } from "@/data/categories";
import { getNewspaper } from "@/data/newspapers";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/field";
import { useBooking } from "@/lib/booking-store";
import { useI18n } from "@/context/language-context";
import { createReceipt, PAYMENT_LABEL, type PaymentMethod } from "@/lib/receipt";
import { useBookingQuote } from "@/lib/use-quote";
import { checkoutSchema, type CheckoutValues } from "@/lib/validation";
import { cn, formatDate, formatINR } from "@/lib/utils";
import { applySpacing } from "@/lib/paragraphs";
import { PriceBreakdown } from "./price-breakdown";
import { ProofCard } from "./proof-card";
import { useToast } from "@/components/ui/toast";
import { receiptPdfData } from "@/lib/ad-pdf";
import { submitAdPdf } from "@/lib/ad-pdf-submit";
import { buildBookingRow, newBookingRef, saveBooking, supabaseConfigured } from "@/lib/supabase/bookings";

const CHECKOUT_TIMEOUT_MS = 30_000;
class CheckoutTimeout extends Error {}
const STAGE_TEXT = { proof: "Sending your payment proof took too long.", save: "Saving your booking took too long.", finalize: "Applying your agency offer took too long.", pay: "The wallet payment took too long." } as const;
/** Rejects with a CheckoutTimeout if the work doesn't finish in 30 seconds. */
function withTimeout<T>(work: Promise<T>, stage: keyof typeof STAGE_TEXT): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new CheckoutTimeout(STAGE_TEXT[stage])), CHECKOUT_TIMEOUT_MS); });
  return Promise.race([work, limit]).finally(() => clearTimeout(timer));
}
/** POST JSON with a 30 s abort; resolves { ok, json } for any HTTP answer, throws CheckoutTimeout / network errors otherwise. */
async function postJson<T>(url: string, body: unknown, stage: keyof typeof STAGE_TEXT): Promise<{ ok: boolean; json: T | undefined }> {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), CHECKOUT_TIMEOUT_MS);
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    return { ok: r.ok, json: (await r.json().catch(() => undefined)) as T | undefined };
  } catch (e) {
    if (ctl.signal.aborted) throw new CheckoutTimeout(STAGE_TEXT[stage]);
    throw e;
  } finally { clearTimeout(timer); }
}

export function Step4Checkout() {
  const { state, update } = useBooking();
  const { t, tl, pn } = useI18n();
  const quote = useBookingQuote(state);
  const [paying, setPaying] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // UPI / bank transfer: the customer pays the company QR / account and uploads the UTR + screenshot, which the admin then verifies.
  const [proof, setProof] = useState<ProofValue>(emptyProof), [showProofErrors, setShowProofErrors] = useState(false);
  const savedBooking = useRef<string | null>(takeResubmitRef()); // a booking saved earlier whose proof submission failed: retry attaches to it instead of creating a second booking
  const toast = useToast();
  const { register, handleSubmit, watch, formState: { errors } } = useForm<CheckoutValues>({
    resolver: zodResolver(checkoutSchema) as unknown as Resolver<CheckoutValues>,
    defaultValues: { paymentMethod: "upi", fullName: "", email: "", phone: "", company: "", gstin: "", address: "" },
  });
  const method = watch("paymentMethod");
  const { data: wallet } = useWallet(0);
  // An approved agency's own offer %, shown here and enforced again on the server (the bill the server records is the one that counts).
  const { data: offerData } = useSwr<AgencyOffer>("/api/agency/offer", { maxAge: 15000 });
  const offerPct = offerData?.approved ? offerData.offerPercent : 0;
  const bill = applyOffer(quote.totals.total, offerPct), hasOffer = offerPct > 0 && bill.discount > 0;
  const totalPaise = Math.round(bill.net * 100), walletShort = !!wallet && wallet.balancePaise < totalPaise;

  const onSubmit = async (values: CheckoutValues) => {
    setSaveError(null);
    const manual = values.paymentMethod === "upi" || values.paymentMethod === "netbanking";
    if (manual && supabaseConfigured && proofError(proof)) { setShowProofErrors(true); document.querySelector("[data-manual-payment]")?.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    if (quote.editionCount === 0 || quote.totals.total <= 0) {
      setSaveError("Rates for this ad aren't published yet. Go back and choose a publication with published rates.");
      return;
    }
    // The ad's photo / artwork must already be in storage, or the saved booking would point at nothing.
    if (supabaseConfigured && state.artwork && !state.artwork.url) {
      setSaveError("Your artwork is still uploading or the upload failed. Go back to Compose and wait for “saved”, or upload it again.");
      return;
    }
    if (values.paymentMethod === "wallet") {
      if (!wallet) { setSaveError("Sign in to pay from your wallet, or choose another payment method."); return; }
      if (walletShort) { setSaveError(`Your wallet has ${formatPaise(wallet.balancePaise)} but this booking is ${formatPaise(totalPaise)}. Add money to your wallet, or choose another payment method.`); return; }
    }
    setPaying(true);
    // What has already happened, so a failure can say plainly whether anything was saved or charged.
    let savedRef: string | null = null;
    let walletRequested = false, walletDebited = false;
    try {
      const customer = { name: values.fullName, mobile: values.phone, email: values.email, address: values.address, company: values.company || undefined, gstin: values.gstin || undefined };
      // No payment gateway yet, so the booking is stored as pending_payment.
      let ref = savedBooking.current ?? newBookingRef();
      let res: Awaited<ReturnType<typeof saveBooking>> = savedBooking.current ? { ok: true, ref } : await withTimeout(saveBooking(buildBookingRow(state, quote, customer, ref, "pending_payment")), "save");
      for (let i = 0; i < 2 && !res.ok && !res.skipped && /duplicate|unique/i.test(res.error ?? ""); i++) {
        ref = newBookingRef(); // reference collision: draw another
        res = await withTimeout(saveBooking(buildBookingRow(state, quote, customer, ref, "pending_payment")), "save");
      }
      if (!res.ok && !res.skipped) {
        setSaveError(`We couldn't save your booking (${res.error}). Nothing was charged. Please try again.`);
        return;
      }
      if (!res.skipped) { savedRef = res.ref ?? ref; savedBooking.current = savedRef; }
      if (res.skipped) toast("Database is not configured, so this booking was not saved online.");
      // Approved agencies: the server prices the bill from the agency's own account (the browser only supplies the booking reference).
      let agencyOffer: { percent: number; discount: number; net: number; gross: number } | undefined;
      if (offerData?.approved && !res.skipped) {
        const { ok, json: fj } = await postJson<{ error?: string; applied?: boolean; percent?: number; discount?: number; net?: number; gross?: number }>("/api/bookings/finalize", { bookingRef: res.ref ?? ref }, "finalize");
        if (!ok) { setSaveError(`${fj?.error ?? "We couldn't apply your agency offer."} Your booking ${savedRef} was saved, but nothing was charged. Please try again.`); return; }
        if (fj?.applied) agencyOffer = { percent: fj.percent ?? 0, discount: fj.discount ?? 0, net: fj.net ?? quote.totals.total, gross: fj.gross ?? quote.totals.total };
      }
      if (manual && !res.skipped) {
        const { ok, json: mj } = await postJson<{ error?: string }>("/api/bookings/payment-proof", { bookingRef: res.ref ?? ref, method: values.paymentMethod, transactionRef: proof.utr.trim(), proofPath: proof.proof!.path }, "proof");
        if (!ok) { setSaveError(`${mj?.error ?? "We couldn't record your payment proof."} Your booking ${savedRef} is saved; press the button again to resend the proof. Nothing was charged by us.`); return; }
      }
      if (values.paymentMethod === "wallet") {
        if (res.skipped) { setSaveError("The booking couldn't be saved online, so the wallet can't be charged. Please try again."); return; }
        walletRequested = true;
        const { ok, json: pj } = await postJson<{ error?: string }>("/api/wallet/pay", { bookingRef: res.ref ?? ref }, "pay");
        if (!ok) { walletRequested = false; setSaveError(`${pj?.error ?? "We couldn't take the payment from your wallet."} Your booking ${savedRef} was saved, but nothing was charged.`); return; }
        walletRequested = false; walletDebited = true; // confirmed
        notifyWalletChanged();
      }
      // Mock payment gateway: simulate a short processing delay.
      await new Promise((r) => window.setTimeout(r, 1500));
      const receipt = createReceipt(
        state,
        quote,
        { fullName: values.fullName, email: values.email, phone: values.phone, company: values.company || undefined, gstin: values.gstin || undefined, address: values.address },
        values.paymentMethod as PaymentMethod,
        res.ref ?? ref,
        agencyOffer,
        values.paymentMethod === "wallet", // paid only when the wallet was really debited above
      );
      savedBooking.current = null;
      const finalReceipt = manual && !res.skipped ? { ...receipt, manualProof: true } : receipt;
      // Release Order / Ad Content PDF for the admin panel. Best effort and time-boxed: it never blocks or undoes the booking.
      if (!res.skipped) {
        const status = finalReceipt.paid ? "Paid (wallet)" : finalReceipt.manualProof ? "Verification pending" : "Payment pending";
        await Promise.race([submitAdPdf({ kind: "booking", ref: res.ref ?? ref, roNumber: finalReceipt.roNumber }, receiptPdfData(finalReceipt, { utr: finalReceipt.manualProof ? proof.utr.trim() : undefined, status })), new Promise<boolean>((r) => window.setTimeout(() => r(false), 15_000))]);
      }
      update({ receipt: finalReceipt });
    } catch (e) {
      const timedOut = e instanceof CheckoutTimeout;
      const saved = savedRef ? ` Your booking ${savedRef} WAS saved.` : "";
      if (!timedOut) console.error("[checkout]", e);
      if (walletDebited) {
        // The money was taken and confirmed; only showing the receipt failed.
        setSaveError(`Your wallet WAS debited and booking ${savedRef} is saved, but we couldn't show the receipt. Don't pay again: find the booking in your account, or contact support quoting ${savedRef}.`);
      } else if (walletRequested) {
        // The wallet request was sent but we never saw the answer: it may have gone through.
        setSaveError(`${timedOut ? "The payment took too long to confirm." : "We lost the connection while paying."}${saved} Your wallet MAY have been debited: check your wallet balance before trying again, and contact support quoting ${savedRef ?? "your booking"} if you were charged.`);
      } else if (timedOut) {
        setSaveError(`${(e as Error).message} Nothing was charged.${saved} Please try again.`);
      } else {
        setSaveError(`Something went wrong while placing your booking. Nothing was charged.${saved} Please try again.`);
      }
    } finally {
      setPaying(false); // the spinner always resets, whatever happened above
    }
  };

  const papers = Object.keys(state.selection).filter((k) => state.selection[k].length);

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-8 lg:grid-cols-[3fr_2fr]">
      <div className="space-y-6">
        <ProofCard state={state} onEdit={() => update({ step: 2, returnToCheckout: true })} />
        <section aria-labelledby="sum-h" className="rounded-md border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-700 dark:bg-zinc-800/60">
          <h3 id="sum-h" className="mb-2 text-lg font-bold text-navy-900 dark:text-zinc-50">{t("Order summary")}</h3>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <div><dt className="text-xs uppercase tracking-wider text-zinc-500">{t("Ad type")}</dt><dd className="font-semibold">{t(getAdType(state.adType).label)}</dd></div>
            <div><dt className="text-xs uppercase tracking-wider text-zinc-500">{t("Category")}</dt><dd className="font-semibold">{(() => { const c = getCategory(state.categoryId); return c ? tl(c.name, c.nameMl) : ""; })()}</dd></div>
            <div><dt className="text-xs uppercase tracking-wider text-zinc-500">{t("Release date")}</dt><dd className="font-semibold">{(state.insertionDates?.length ? state.insertionDates : state.releaseDate ? [state.releaseDate] : []).map((d) => formatDate(d)).join(", ")}</dd></div>
            <div><dt className="text-xs uppercase tracking-wider text-zinc-500">{t("Editions")}</dt><dd className="font-semibold">{papers.map((p) => `${pn(getNewspaper(p)!)} (${state.selection[p].length})`).join(", ")}</dd></div>
          </dl>
          {(state.adType === "classified-text" || (!state.artwork && !!state.text.trim())) && <pre className="paper-grain mt-3 max-h-40 overflow-auto whitespace-pre-wrap rounded border border-zinc-300 bg-paper p-3 font-clipping text-sm text-zinc-900">{applySpacing(state.text, state.paragraphSpacing).trim()}</pre>}
        </section>

        <section aria-labelledby="contact-h" className="space-y-4">
          <h3 id="contact-h" className="text-lg font-bold text-navy-900 dark:text-zinc-50">{t("Advertiser details")}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="fullName" label={t("Full name")} required error={errors.fullName?.message}>
              <Input id="fullName" autoComplete="name" aria-invalid={!!errors.fullName} aria-describedby={errors.fullName ? "fullName-error" : undefined} {...register("fullName")} />
            </Field>
            <Field id="phone" label={t("Mobile number")} required error={errors.phone?.message}>
              <Input id="phone" type="tel" inputMode="numeric" maxLength={10} autoComplete="tel-national" aria-invalid={!!errors.phone} aria-describedby={errors.phone ? "phone-error" : undefined} {...register("phone")} />
            </Field>
            <Field id="email" label={t("Email")} required error={errors.email?.message} className="sm:col-span-2">
              <Input id="email" type="email" autoComplete="email" aria-invalid={!!errors.email} aria-describedby={errors.email ? "email-error" : undefined} {...register("email")} />
            </Field>
            <Field id="company" label={t("Company (optional)")}>
              <Input id="company" autoComplete="organization" {...register("company")} />
            </Field>
            <Field id="gstin" label={t("GSTIN (optional)")} error={errors.gstin?.message} hint={t("For a GST invoice in the company's name.")}>
              <Input id="gstin" className="uppercase" maxLength={15} aria-invalid={!!errors.gstin} aria-describedby={errors.gstin ? "gstin-error" : "gstin-hint"} {...register("gstin")} />
            </Field>
            <Field id="address" label={t("Billing address")} required error={errors.address?.message} className="sm:col-span-2">
              <Textarea id="address" rows={2} autoComplete="street-address" aria-invalid={!!errors.address} aria-describedby={errors.address ? "address-error" : undefined} {...register("address")} />
            </Field>
          </div>
        </section>

        <fieldset>
          <legend className="mb-2 text-lg font-bold text-navy-900 dark:text-zinc-50">{t("Payment method")}</legend>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
              <label key={m} className={cn("cursor-pointer rounded border px-3 py-3 text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-navy-500", method === m ? "border-navy-700 bg-navy-50 ring-1 ring-navy-700 dark:bg-navy-900/60" : "border-zinc-300 bg-white dark:bg-zinc-800")}>
                <input type="radio" value={m} className="sr-only" {...register("paymentMethod")} />
                {t(PAYMENT_LABEL[m])}{m === "wallet" && wallet && <span className="mt-0.5 block text-xs font-normal text-zinc-600 dark:text-zinc-300">{formatPaise(wallet.balancePaise)} available</span>}
              </label>
            ))}
          </div>
          {method === "wallet" && (
            <p role="status" className={cn("mt-2 text-sm font-semibold", walletShort ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300")} data-wallet-checkout>
              {!wallet ? "Sign in to pay from your wallet." : walletShort ? <>Not enough balance ({formatPaise(wallet.balancePaise)} available, {formatPaise(totalPaise)} needed). <Link href="/wallet" className="underline">Add money</Link></> : `${formatPaise(totalPaise)} will be deducted from your ${formatPaise(wallet.balancePaise)} balance.`}
            </p>
          )}
          {(method === "upi" || method === "netbanking") && supabaseConfigured && <ManualPaymentPanel net={bill.net} gross={bill.gross} offerPct={hasOffer ? offerPct : 0} value={proof} onChange={setProof} disabled={paying} showErrors={showProofErrors} />}
          <p className="mt-2 text-xs text-zinc-500">{(method === "upi" || method === "netbanking") && supabaseConfigured ? "Your booking is confirmed once our team verifies the payment you've uploaded." : <>{t("Demo checkout: no real payment is taken and no card details are collected.")} {method !== "wallet" && "Only Wallet payments confirm a booking right now; other methods keep it as Payment Pending."}</>}</p>
        </fieldset>
      </div>

      <aside className="lg:sticky lg:top-[152px] lg:self-start">
        <Card className="p-5 sm:p-6">
          <h3 className="mb-3 text-lg font-bold text-navy-900 dark:text-zinc-50">{t("Price breakdown")}</h3>
          <PriceBreakdown quote={quote} adType={state.adType} tintColor={state.enhancements.tintColor} showEditions />
          {hasOffer && (
            <dl className="mt-3 space-y-1 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm dark:border-emerald-500/40 dark:bg-emerald-500/10" data-agency-offer>
              <div className="flex justify-between"><dt>{t("Subtotal")}</dt><dd className="tabular-nums">{formatINR(bill.gross, { decimals: true })}</dd></div>
              <div className="flex justify-between font-semibold text-emerald-800 dark:text-emerald-200"><dt>{t("Agency offer")} (−{offerPct}%)</dt><dd className="tabular-nums">−{formatINR(bill.discount, { decimals: true })}</dd></div>
              <div className="flex justify-between border-t border-emerald-300 pt-1 text-base font-extrabold"><dt>{t("Net payable")}</dt><dd className="tabular-nums">{formatINR(bill.net, { decimals: true })}</dd></div>
            </dl>
          )}
          <div className="mt-4">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-navy-800" aria-invalid={!!errors.terms} {...register("terms")} />
              <span>{t("I confirm the ad content is accurate and accept the publication's terms & conditions.")}</span>
            </label>
            {errors.terms && <p role="alert" className="mt-1 text-xs font-medium text-red-700 dark:text-red-200">{t(errors.terms.message ?? "")}</p>}
          </div>
          {saveError && <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm font-medium text-red-800 dark:bg-red-500/20 dark:text-red-200">{saveError}</p>}
          <Button type="submit" size="lg" className="mt-4 w-full" disabled={paying}>
            {paying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {t("Processing payment…")}
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" aria-hidden="true" /> {t("Pay {amount}", { amount: formatINR(bill.net, { decimals: true }) })}
              </>
            )}
          </Button>
          <Button variant="ghost" className="mt-2 w-full" disabled={paying} onClick={() => update({ step: 3 })}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t("Back to scheduling")}
          </Button>
        </Card>
      </aside>
    </form>
  );
}
