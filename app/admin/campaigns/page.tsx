import type { Metadata } from "next";
import { CampaignSender } from "@/components/admin/campaign-sender";

export const metadata: Metadata = { title: "WhatsApp Campaigns" };
export const dynamic = "force-dynamic";

/** Admin-only (proxy.ts + the admin layout both enforce the role). */
export default function CampaignsPage() {
  return <CampaignSender />;
}
