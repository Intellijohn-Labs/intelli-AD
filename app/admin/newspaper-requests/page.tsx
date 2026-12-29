import type { Metadata } from "next";
import { NewspaperRequests } from "@/components/admin/newspaper-requests";

export const metadata: Metadata = { title: "Newspaper Requests" };
export const dynamic = "force-dynamic";

/** Admin-only (proxy.ts + the admin layout both enforce the role). */
export default function NewspaperRequestsPage() {
  return <NewspaperRequests />;
}
