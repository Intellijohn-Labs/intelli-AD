import type { Metadata } from "next";
import { MyBookings } from "@/components/account/my-bookings";

export const metadata: Metadata = { title: "Track Booking" };

export default function BookingsPage() {
  return <MyBookings />;
}
