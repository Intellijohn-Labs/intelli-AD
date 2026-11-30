import type { Metadata } from "next";
import { AgenciesOffers } from "@/components/admin/agencies-offers";

export const metadata: Metadata = { title: "Agencies & Offers" };
export const dynamic = "force-dynamic";

export default function AgenciesPage() {
  return <AgenciesOffers />;
}
