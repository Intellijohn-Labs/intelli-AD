/** Hand-off between the confirmation screen and Review & Pay: after the admin rejects a payment proof, the customer resubmits against the SAME booking. */
let ref: string | null = null;
export const setResubmitRef = (r: string) => { ref = r; };
export const takeResubmitRef = (): string | null => { const r = ref; ref = null; return r; };
