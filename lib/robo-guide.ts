import { COMPANY } from "@/lib/company";

/**
 * Robo Assistant's English-only help engine: a keyword-scored knowledge base for the wallet, the Invitation & Greeting Studio,
 * newspaper ad booking / tracking and Agency / Akshaya accounts. Runs in the browser (instant, free) and knows the signed-in
 * user's live wallet balance and the current prices when the wallet has loaded.
 */
export interface GuideCtx { signedIn: boolean; balancePaise: number | null; imagePaise: number | null; videoPaise: number | null; unlockPaise: number | null }
interface G { id: string; keys: string[]; a: (c: GuideCtx) => string; human?: boolean }

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const img = (c: GuideCtx) => rupees(c.imagePaise ?? 100), vid = (c: GuideCtx) => rupees(c.videoPaise ?? 200), unl = (c: GuideCtx) => rupees(c.unlockPaise ?? 2900);
const P1 = COMPANY.phones[0].display, MAIL = COMPANY.email;

export const NUDGES = [
  "Hi, I'm Robo Assistant! Need help with your Wallet, Studio cards, or Newspaper ads? Click me anytime.",
  "I'm Robo Assistant — ask me anything about wallet balance, template unlocks, or booking an ad!",
  "Have a question about the site or your wallet? Click me, I'm here to assist you!",
];

export const GUIDE_GREETING = (balance: string | null) => `Hi, I'm Robo Assistant 🤖, your guide to the AI Ad Manager. Ask me about your wallet, the Invitation & Greeting Studio, newspaper ad booking, or Agency accounts.${balance ? ` Your wallet balance is ${balance}.` : ""}`;

export const GUIDE_CHIPS: { label: string; q: string }[] = [
  { label: "How does the wallet work?", q: "How does the wallet work?" },
  { label: "What are the rates?", q: "What are the rates for cards, videos and premium templates?" },
  { label: "My wallet balance", q: "What is my wallet balance?" },
  { label: "Unlock a premium template", q: "How do I unlock a premium template?" },
  { label: "Add guests & send", q: "How do I add guests and send cards?" },
  { label: "Edit or delete text", q: "How do I edit or delete text layers?" },
  { label: "Book a newspaper ad", q: "How do I book a newspaper ad?" },
  { label: "Track my booking", q: "How do I track my booking?" },
  { label: "Agency offers", q: "How do I register as an agency and get the offer discount?" },
  { label: "Contact support", q: "Contact support" },
];

const KB: G[] = [
  { id: "balance", keys: ["my balance", "wallet balance", "balance", "how much money", "how much do i have", "money left", "funds"],
    a: (c) => c.balancePaise !== null ? `Your wallet balance is ${rupees(c.balancePaise)}. Tap the balance in the top bar, or open the Wallet page, to see your passbook with every credit and spend.` : c.signedIn ? "I couldn't load your balance just now. Open the Wallet page from the top bar to see it." : "Sign in to see your wallet balance. After signing in, it appears as a coin chip in the top bar." },
  { id: "addmoney", keys: ["add money", "top up", "topup", "top-up", "recharge", "add funds", "load wallet", "deposit", "add balance", "buy credits", "no balance", "insufficient", "low balance"],
    a: () => `To add money, open the Wallet page and tap Add Money. If instant top-ups aren't enabled for your account yet, contact support and our team will credit your wallet: WhatsApp or call ${P1}, or email ${MAIL}. Your balance updates in the top bar right after.`, human: true },
  { id: "rates", keys: ["rates", "pricing", "price", "prices", "how much", "cost", "charge", "charges", "fee", "per card", "per video", "per guest", "rupee"],
    a: (c) => `Studio pricing 💰: ${img(c)} per image card and ${vid(c)} per video greeting, charged per guest when a message is queued for WhatsApp. Premium templates are a one-time ${unl(c)} unlock (some templates have their own price) and stay unlocked for your account. Your own custom uploads are free. If a WhatsApp dispatch fails, the amount is refunded to your wallet automatically. Newspaper ad prices come from the Rate Cards.` },
  { id: "wallet", keys: ["wallet", "how does the wallet work", "how wallet works", "passbook", "wallet work", "coins", "credits"],
    a: (c) => `The wallet 🪙 is your prepaid balance for the Studio and bookings. Add money once, then every card or video you send is deducted per guest (${img(c)} image, ${vid(c)} video), and premium templates cost a one-time ${unl(c)}. Your balance is never negative, every change is in your passbook, and failed WhatsApp sends are refunded automatically.${c.balancePaise !== null ? ` Right now you have ${rupees(c.balancePaise)}.` : ""}` },
  { id: "refund", keys: ["refund", "refunded", "failed", "failure", "didn't send", "not delivered", "money back", "deducted", "charged twice"],
    a: () => "Refunds ↩️: if WhatsApp dispatch fails for a guest, the amount charged for that guest is returned to your wallet automatically and shows in your passbook as a refund. If you see a charge you don't understand, send us the details on WhatsApp and we'll check it." , human: true },
  { id: "unlock", keys: ["unlock", "premium", "premium template", "locked", "unlock template", "paid template", "lifetime", "one-time"],
    a: (c) => `Premium templates ✨: you can preview and customise a premium template for free. To generate or send with it, tap Unlock (a one-time ${unl(c)} from your wallet). It then stays unlocked for your account forever. Free templates need no unlock. If your balance is short, you'll be asked to add money first.` },
  { id: "free", keys: ["free template", "free templates", "free vs premium", "which template", "choose template", "pick template", "template", "templates", "custom upload", "upload template"],
    a: () => "Templates 🎨: pick one from the template list in the Invitation / Greeting Studio. Badges show which are Free and which are Premium. You can also upload your own design, which is free to use. Use the filters to narrow by occasion (wedding, birthday, festival and more)." },
  { id: "textedit", keys: ["edit text", "delete text", "remove text", "text layer", "text layers", "text box", "drag text", "move text", "your text", "custom text", "add text", "delete layer", "remove layer"],
    a: () => "Text layers ✍️: click '+ Add Text Box' to add a line, then click it on the card to select it. Drag to move, and use the panel to change the text, font, colour and size. To delete, press Delete or Backspace (when you're not typing in a field), or use the Delete button. Built-in sections can be removed the same way and brought back with 'Restore'. In the Fullscreen Editor, the left sidebar lists every text layer with Select and Delete buttons." },
  { id: "fullscreen", keys: ["fullscreen", "full screen", "enlarge", "big editor", "canvas editor", "fullscreen editor"],
    a: () => "Fullscreen Editor 🖥️: tap Enlarge on the preview to edit on a big canvas. Add text, images and elements, drag and resize them, and see layers listed in the sidebar. Changes appear in the normal preview and in the cards that get sent. Esc deselects, then exits; Ctrl/Cmd+Z undoes." },
  { id: "guests", keys: ["add guests", "guest", "guests", "csv", "bulk", "upload guests", "paste", "contacts", "phone numbers", "100 guests", "many guests", "send cards", "send to guests"],
    a: () => "Guests 👥: add them one at a time, upload a CSV (name and phone), or paste a list. Then tap Generate to preview each personalised card, and Send to queue them on WhatsApp through the Waau Panel. Each guest is charged from your wallet when their message is queued, and refunded if it fails." },
  { id: "send", keys: ["send", "whatsapp", "waau", "waau panel", "dispatch", "deliver", "queue"],
    a: () => "Sending 📲: the Studio queues your cards or videos to WhatsApp through the Waau Panel. You'll see each guest's status as it goes. Make sure the template is unlocked (if premium) and your wallet has enough balance for the guests you selected." },
  { id: "studio", keys: ["studio", "invitation", "invitation card", "greeting", "greeting card", "video greeting", "wedding card", "create card", "make card"],
    a: () => "The Invitation & Greeting Studio 💌: choose Invitation or Greeting, pick a template, fill in the details, style the text (font, colour, animation), add your logo or photos, then add guests and send over WhatsApp. Greetings can also be made as short videos." },
  { id: "book", keys: ["book", "booking", "book ad", "newspaper", "newspaper ad", "advertise", "advertisement", "place ad", "publish ad", "rate card", "rate cards", "publication", "edition", "ad size", "design"],
    a: () => "Booking a newspaper ad 📰: 1) Browse the Rate Cards, then open Book. 2) Choose the publication, edition and ad type or size. 3) Write your ad, upload a design, or generate one. 4) Pick your release dates. 5) Review the price and pay. Agencies see their offer discount on the review step. Save as an Ad Draft any time and finish later." },
  { id: "track", keys: ["track", "track booking", "my bookings", "booking status", "status", "receipt", "where is my ad", "order status"],
    a: () => "Tracking 📦: use Track Booking in the top bar, or My Bookings in your account menu, to see each ad's status, release date and receipt. Keep your booking ID handy." },
  { id: "agency", keys: ["agency", "akshaya", "agent", "partner", "register as agency", "agency offer", "agency discount", "offer", "discount", "commission", "approval", "approved"],
    a: () => "Agency / Akshaya accounts 🏢: on the login page, open the Agency / Akshaya tab and register (including your district). An admin reviews the request; until it's approved you can't use agency features. Once approved, your offer percentage (an individual rate if set, otherwise the default) is taken off your newspaper bookings automatically, and you'll see Subtotal, Agency offer and Net payable at review." },
  { id: "login", keys: ["login", "log in", "sign in", "sign up", "register", "account", "password", "logout"],
    a: () => "Accounts 🔐: use Login in the top bar to sign in or create an account. Agencies and Akshaya centres use the Agency / Akshaya tab. Your wallet, bookings and unlocked templates belong to your account." },
  { id: "contact", keys: ["contact", "support", "help", "human", "agent", "call", "phone", "email", "talk to someone", "whatsapp support", "customer care"],
    a: () => `Support 💬: our team is on WhatsApp and phone at ${P1}, or email ${MAIL}. Tap the WhatsApp button below and we'll help with wallet top-ups, templates or bookings.`, human: true },
  { id: "hi", keys: ["hi", "hello", "hey", "good morning", "good afternoon", "good evening", "who are you", "what can you do"],
    a: (c) => GUIDE_GREETING(c.balancePaise !== null ? rupees(c.balancePaise) : null) },
  { id: "thanks", keys: ["thanks", "thank you", "thx", "great", "perfect", "bye", "goodbye"],
    a: () => "You're welcome! I'm always one click away if you need anything else. 🤖" },
];

const FALLBACK = "I'm not sure about that one yet. I can help with your wallet and prices, the Invitation & Greeting Studio, newspaper ad booking and tracking, and Agency accounts. Try one of the quick questions, or chat with our team on WhatsApp.";
const NON_ENGLISH = "I can only reply in English for now. Please ask your question in English, or tap one of the quick questions below. For anything else, our team is on WhatsApp.";

/** Best-scoring answer; null-safe. Longer keyword matches count more, so specific questions beat generic ones. */
export function guideAnswer(q: string, c: GuideCtx): { text: string; human: boolean; id: string } {
  const norm = q.toLowerCase().replace(/[^a-z0-9\s'-]/g, " ").replace(/\s+/g, " ").trim(), padded = ` ${norm} `;
  let best: { g: G; score: number } | null = null;
  for (const g of KB) {
    let score = 0;
    for (const k of g.keys) if (k.includes(" ") ? norm.includes(k) : padded.includes(` ${k} `) || (k.length > 4 && norm.includes(k))) score += k.length >= 8 ? 3 : k.length >= 5 ? 2 : 1;
    if (score > 0 && (!best || score > best.score)) best = { g, score };
  }
  if (best) return { text: best.g.a(c), human: !!best.g.human, id: best.g.id };
  if (/[^\x00-\x7F]/.test(q.replace(/[‘’“”–—₹]/g, "")) ) return { text: NON_ENGLISH, human: true, id: "non-english" };
  return { text: FALLBACK, human: true, id: "fallback" };
}
