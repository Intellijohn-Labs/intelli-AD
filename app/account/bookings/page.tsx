import type { Metadata } from "next";
import { MyBookings } from "@/components/account/my-bookings";

export const metadata: Metadata = { title: "My Bookings" };

export default function BookingsPage() {
  return <MyBookings />;
}
