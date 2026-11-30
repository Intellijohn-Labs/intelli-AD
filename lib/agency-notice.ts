import type { AgencyStatus } from "@/lib/agency-shared";
import { COMPANY } from "@/lib/company";

const CONTACT = `${COMPANY.email} or ${COMPANY.phones[0].display}`;
/** What an unapproved agency / Akshaya account is told, by status (pending when the status isn't known yet). */
export function agencyNotice(status: AgencyStatus | null | undefined) {
  if (status === "rejected") return { title: "Partner request not approved", body: `Your agency registration wasn't approved, so partner features stay off. If you think this is a mistake, contact support: ${CONTACT}.` };
  if (status === "suspended") return { title: "Partner account suspended", body: `Your agency access is suspended for now. Contact support to have it reactivated: ${CONTACT}.` };
  return { title: "Partner account pending", body: "Your partner account is waiting for Admin approval. Agency features and your agency offer switch on as soon as it is approved. Contact support if it takes long." };
}
