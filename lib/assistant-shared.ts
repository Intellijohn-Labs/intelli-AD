/** The live site snapshot Robo Assistant answers from. Built on the server from the database on every request, never cached. */
export interface RateHighlight { paper: string; editions: number; classifiedFromRs: number | null; displayPerSqCmRs: number | null }
export interface AssistantSnapshot {
  /** Admin-set studio prices in paise, or null when the pricing table isn't set up / unreachable. */
  pricing: { imagePaise: number; videoPaise: number; unlockPaise: number } | null;
  /** Built-in + company templates: counts and every premium one with its own unlock price (paise). */
  templates: { free: number; premium: number; premiumList: { name: string; pricePaise: number }[] } | null;
  rates: RateHighlight[] | null;
  agencyDefaultPercent: number | null;
  contact: { phone: string; email: string };
  /** Only for a signed-in user. */
  user: { balancePaise: number | null; unlockedCount: number; agency: { status: string; offerPercent: number } | null } | null;
  at: number;
}
