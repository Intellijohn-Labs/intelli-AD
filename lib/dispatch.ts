/** Hand-off of a confirmed booking to the newspaper, recorded by the admin in bookings.customer_details.dispatch. */
export interface Dispatch { sentAt: string; reference?: string; note?: string; by?: string }
