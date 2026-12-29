import type { Metadata } from "next";
import { NewspaperRequestForm } from "@/components/agency/newspaper-request-form";

export const metadata: Metadata = { title: "Newspaper Ad Request" };

/** Approved partners only (proxy.ts sends everyone else to sign-in); the API additionally requires the akshaya role. */
export default function NewspaperRequestPage() {
  return <NewspaperRequestForm />;
}
