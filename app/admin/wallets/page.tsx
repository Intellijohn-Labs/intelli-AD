import type { Metadata } from "next";
import { StudioPricingWallets } from "@/components/admin/studio-pricing-wallets";

export const metadata: Metadata = { title: "Studio Pricing & Wallets" };
export const dynamic = "force-dynamic";

export default function StudioPricingWalletsPage() {
  return <StudioPricingWallets />;
}
