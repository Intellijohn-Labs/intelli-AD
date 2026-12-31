"use client";

import { motion } from "framer-motion";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useBooking } from "@/lib/booking-store";
import { setResubmitRef } from "@/lib/resubmit-proof";
import { ArrowLeft, CheckCircle2, Circle, Clock, Download, Loader2, Printer, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useI18n } from "@/context/language-context";
import { PAYMENT_LABEL, receiptToHtml, type ReceiptData } from "@/lib/receipt";
import { cn, formatDate, formatDateTime, formatINR } from "@/lib/utils";

const STAGES = [
  { label: "Booking received", note: "Your order is in our system" },
  { label: "Payment confirmed", note: "Payment captured" },
  { label: "Release Order issued", note: "RO sent to the publication" },
  { label: "Creative proofing", note: "Publication desk is verifying content & documents" },
  { label: "Scheduled for print", note: "Confirmed for the release date" },
  { label: "Published", note: "Tear sheet emailed after print" },
];
const PAID_DONE = 3, PENDING_DONE = 1; // stages completed: paid bookings are past "Payment confirmed"; unpaid ones wait at it

export function Confirmation({ receipt, onNew, onEdit }: { receipt: ReceiptData; onNew: () => void; onEdit?: () => void }) {
  const { t, tl } = useI18n();
  const { update } = useBooking();
  // While the admin is still checking a UPI / bank-transfer proof, ask the server every 7 s (only while this tab is visible) and flip the screen the moment the admin decides.
  const [rejected, setRejected] = useState<{ note: string | null } | null>(null);
  const waiting = !!receipt.manualProof && !receipt.paid;
  // After payment is confirmed, keep watching (slowly) until the admin sends the ad to the newspaper.
  const watching = receipt.bookingId.startsWith("INT-") && !receipt.dispatched && (waiting || !!receipt.paid);
  useEffect(() => {
    if (!watching) return;
    let live = true;
    const check = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/bookings/status?ref=${encodeURIComponent(receipt.bookingId)}`, { cache: "no-store" });
        if (!live || !r.ok) return;
        const j = (await r.json()) as { status: string; paymentStatus: string | null; note: string | null; dispatched?: boolean };
        if (j.status === "confirmed" || j.paymentStatus === "verified") { if (!receipt.paid || (j.dispatched && !receipt.dispatched)) update({ receipt: { ...receipt, paid: true, manualProof: false, ...(j.dispatched ? { dispatched: true } : {}) } }); }
        else if (j.paymentStatus === "rejected") setRejected({ note: j.note });
        else setRejected(null);
      } catch { /* try again on the next tick */ }
    };
    void check();
    const timer = setInterval(() => void check(), waiting ? 7000 : 20000);
    const onVisible = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [watching, waiting, receipt, update]);
  const resubmit = () => { setResubmitRef(receipt.bookingId); update({ receipt: null, step: 4, returnToCheckout: false }); };
  const tot = receipt.quote.totals, paid = receipt.paid ?? receipt.paymentMethod === "wallet", DONE = paid ? (receipt.dispatched ? PAID_DONE + 1 : PAID_DONE) : PENDING_DONE;
  const download = () => {
    const blob = new Blob([receiptToHtml(receipt)], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Release-Order-${receipt.roNumber.replaceAll("/", "-")}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="text-center">
        {paid ? <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" aria-hidden="true" /> : <Clock className="mx-auto h-14 w-14 text-amber-600" aria-hidden="true" />}
        <h2 className="mt-3 text-3xl font-bold text-navy-900 dark:text-zinc-50">{paid ? t("Booking confirmed") : rejected ? "Payment could not be verified" : receipt.manualProof ? "Booking received: payment verification pending" : "Booking received: payment pending"}</h2>
        <p className="mt-1 text-zinc-600 dark:text-slate-200">
          {paid ? (receipt.paymentMethod === "wallet" ? "Payment received from your wallet. Download your Release Order below." : "Your payment has been verified and the booking is confirmed. Download your Release Order below.") : rejected ? `Our team couldn't verify your payment${rejected.note ? `: ${rejected.note}` : "."} Please resubmit your UTR and screenshot.` : (receipt.manualProof ? "We've received your payment proof. Our team will verify the payment and confirm your booking shortly." : "Your booking is saved but is not confirmed until it is paid. Open Track Booking and pay from your wallet to confirm it.")} Keep your Booking ID and track it any time from Track Booking in the top bar, using the mobile number or email you entered.
        </p>
      </motion.div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="mb-4 text-lg font-bold">{t("Order status")}</h3>
          <ol className="space-y-0">
            {STAGES.map((s, i) => {
              const done = i < DONE;
              const active = i === DONE;
              return (
                <motion.li key={s.label} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.12 * i }} className="relative flex gap-3 pb-5 last:pb-0" aria-current={active ? "step" : undefined}>
                  {i < STAGES.length - 1 && <span className={cn("absolute top-6 left-[11px] h-[calc(100%-1.5rem)] w-0.5", done ? "bg-emerald-500" : "bg-zinc-300")} aria-hidden="true" />}
                  {done ? <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" /> : active ? <Loader2 className="h-6 w-6 shrink-0 animate-spin text-navy-600" aria-hidden="true" /> : <Circle className="h-6 w-6 shrink-0 text-zinc-300" aria-hidden="true" />}
                  <div>
                    <p className={cn("text-sm font-semibold", !done && !active && "text-zinc-400")}>
                      {!paid && i === 1 ? (receipt.manualProof ? "Payment verification pending" : "Awaiting payment") : t(s.label)}
                      <span className="sr-only">{done ? " (complete)" : active ? " (in progress)" : " (pending)"}</span>
                    </p>
                    <p className="text-xs text-zinc-500">{!paid && i === 1 ? (receipt.manualProof ? "Our team is checking your UTR and screenshot" : "Not confirmed until paid (pay from your wallet)") : t(s.note)}</p>
                  </div>
                </motion.li>
              );
            })}
          </ol>
        </Card>

        <div className="space-y-4">
          <Card id="release-order" className="p-5 text-sm">
            <div className="flex items-start justify-between border-b-2 border-double border-navy-800 pb-3">
              <div>
                <div className="flex items-center gap-2.5"><Image src="/logo.png" alt="AI admanager" width={44} height={44} className="h-11 w-11 rounded-lg" /></div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-zinc-500">{t("Release Order")}</p>
              </div>
              <span className={cn("rotate-[-4deg] rounded border-2 px-2 py-0.5 text-xs font-black", paid ? "border-zinc-900 text-zinc-900" : "border-amber-600 text-amber-700")}>{paid ? t("PAID") : (rejected ? "REJECTED" : receipt.manualProof ? "VERIFYING" : "PAYMENT PENDING")}</span>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
              {[
                [t("RO number"), receipt.roNumber],
                [t("Booking ID"), receipt.bookingId],
                [t("Release date"), (receipt.insertionDates?.length ? receipt.insertionDates : [receipt.releaseDate]).map((d) => formatDate(d)).join(", ")],
                [t("Ad"), `${t(receipt.adTypeLabel)} · ${receipt.categoryName}`],
                [t("Payment"), t(PAYMENT_LABEL[receipt.paymentMethod])],
                [paid ? t("Paid on") : "Booked on", formatDateTime(receipt.paidAt)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[11px] uppercase tracking-wider text-zinc-500">{k}</dt>
                  <dd className="font-semibold break-words">{v}</dd>
                </div>
              ))}
            </dl>
            <ul className="mt-3 divide-y divide-zinc-200 border-t border-zinc-200">
              {receipt.quote.lines.map((l) => (
                <li key={l.editionId} className="flex justify-between py-1.5">
                  <span>{l.newspaperName} – {l.editionName}</span>
                  <span className="tabular-nums">{formatINR(l.net, { decimals: true })}</span>
                </li>
              ))}
            </ul>
            {receipt.agencyOffer ? (
              <div className="mt-2 space-y-1 border-t-2 border-navy-800 pt-2" data-agency-bill>
                <div className="flex justify-between"><span>{t("Subtotal (incl. GST {gst})", { gst: formatINR(tot.gst, { decimals: true }) })}</span><span className="tabular-nums">{formatINR(receipt.agencyOffer.gross, { decimals: true })}</span></div>
                <div className="flex justify-between font-semibold text-emerald-700 dark:text-emerald-300"><span>{t("Agency offer")} (−{receipt.agencyOffer.percent}%)</span><span className="tabular-nums">−{formatINR(receipt.agencyOffer.discount, { decimals: true })}</span></div>
                <div className="flex justify-between border-t border-zinc-300 pt-1 font-bold"><span>{t("Net payable")}</span><span className="tabular-nums">{formatINR(receipt.agencyOffer.net, { decimals: true })}</span></div>
              </div>
            ) : (
              <div className="mt-2 flex justify-between border-t-2 border-navy-800 pt-2 font-bold">
                <span>{paid ? t("Total paid (incl. GST {gst})", { gst: formatINR(tot.gst, { decimals: true }) }) : `Total payable (incl. GST ${formatINR(tot.gst, { decimals: true })})`}</span>
                <span className="tabular-nums">{formatINR(tot.total, { decimals: true })}</span>
              </div>
            )}
          </Card>
          <div className="flex flex-wrap gap-3">
            <Button onClick={download}>
              <Download className="h-4 w-4" aria-hidden="true" /> {t("Download Release Order")}
            </Button>
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden="true" /> {t("Print / Save PDF")}
            </Button>
            {rejected && (
              <Button onClick={resubmit}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Resubmit payment proof
              </Button>
            )}
            {!paid && !receipt.manualProof && onEdit && (
              <Button variant="secondary" onClick={onEdit}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to review
              </Button>
            )}
            <Button variant="ghost" onClick={onNew}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> {t("Book another ad")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
