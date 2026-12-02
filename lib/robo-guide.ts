import { COMPANY } from "@/lib/company";
import type { AssistantSnapshot } from "@/lib/assistant-shared";
import { detectLang, type Lang } from "@/lib/robo-lang";

/**
 * Robo Assistant's offline help engine: a keyword-scored knowledge base for the wallet, the Invitation & Greeting Studio, newspaper ad booking /
 * tracking and Agency / Akshaya accounts. It answers in the language and script the user wrote in: English, Malayalam, Manglish (every entry), and
 * Hindi, Hinglish and Tamil (the most common questions). Anything it cannot answer in the user's language goes to /api/assistant, and if that is
 * unavailable the user gets a localised "please use the quick questions / WhatsApp" reply, never an answer in a different language.
 * Knows the signed-in user's live wallet balance and the current prices once the wallet has loaded.
 */
export interface GuideCtx { signedIn: boolean; balancePaise: number | null; imagePaise: number | null; videoPaise: number | null; unlockPaise: number | null; /** The live site snapshot (database, fetched fresh by the chat); every price and rate below comes from it. */ snap: AssistantSnapshot | null }
type Texts = Partial<Record<Lang, string>> & { en: string };
interface G { id: string; keys: string[]; t: (c: GuideCtx) => Texts; human?: boolean }

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const RATE_TOKEN = "\u0001RATE\u0001"; // swapped for a localized "current rate" phrase when the live price couldn't be loaded (no hardcoded numbers)
const money = (p: number | null) => (p === null ? RATE_TOKEN : rupees(p));
const img = (c: GuideCtx) => money(c.imagePaise), vid = (c: GuideCtx) => money(c.videoPaise), unl = (c: GuideCtx) => money(c.unlockPaise);
const NO_RATE: Record<Lang, string> = { en: "the current rate (shown in the Studio)", ml: "നിലവിലെ നിരക്ക് (Studio-യിൽ കാണാം)", mg: "ippozhathe nirakku (Studio-il kaanam)", hi: "मौजूदा दर (Studio में दिखती है)", hg: "maujooda rate (Studio mein dikhta hai)", ta: "தற்போதைய கட்டணம் (Studio-வில் தெரியும்)" };
const LBL = {
  prem: { en: "Premium unlock prices right now", ml: "പ്രീമിയം അൺലോക്ക് വിലകൾ ഇപ്പോൾ", mg: "Premium unlock vilakal ippol", hi: "प्रीमियम अनलॉक की मौजूदा कीमतें", hg: "Premium unlock ki maujooda keematein", ta: "பிரீமியம் திறப்பு விலைகள் இப்போது" },
  count: { en: "Templates: {f} free, {p} premium", ml: "ടെംപ്ലേറ്റുകൾ: {f} സൗജന്യം, {p} പ്രീമിയം", mg: "Templates: {f} free, {p} premium", hi: "टेम्पलेट: {f} मुफ़्त, {p} प्रीमियम", hg: "Templates: {f} free, {p} premium", ta: "டெம்ப்ளேட்கள்: {f} இலவசம், {p} பிரீமியம்" },
  rates: { en: "Newspaper rates (from)", ml: "പത്ര നിരക്കുകൾ (തുടക്കം)", mg: "Newspaper nirakkukal (thudakkam)", hi: "अखबार दरें (से शुरू)", hg: "Newspaper rates (se shuru)", ta: "செய்தித்தாள் விலைகள் (தொடக்கம்)" },
  cls: { en: "classified", ml: "ക്ലാസിഫൈഡ്", mg: "classified", hi: "क्लासिफाइड", hg: "classified", ta: "வகைப்படுத்தப்பட்ட" },
  disp: { en: "display", ml: "ഡിസ്പ്ലേ", mg: "display", hi: "डिस्प्ले", hg: "display", ta: "டிஸ்ப்ளே" },
  agency: { en: "Current default agency offer", ml: "നിലവിലെ സ്ഥിര ഏജൻസി ഓഫർ", mg: "Ippozhathe default agency offer", hi: "मौजूदा डिफ़ॉल्ट एजेंसी ऑफर", hg: "Maujooda default agency offer", ta: "தற்போதைய இயல்புநிலை முகவர் சலுகை" },
  mine: { en: "Your agency status", ml: "നിങ്ങളുടെ ഏജൻസി സ്ഥിതി", mg: "Ningalude agency status", hi: "आपका एजेंसी स्टेटस", hg: "Aapka agency status", ta: "உங்கள் முகவர் நிலை" },
};
/** The live-data line appended to an answer, in the user's language (names and numbers are language-neutral). Empty when the snapshot has nothing for this topic. */
function liveExtra(id: string, c: GuideCtx, lang: Lang): string {
  const s = c.snap; if (!s) return "";
  const out: string[] = [];
  const prem = () => { if (s.templates?.premiumList.length) out.push(`${LBL.prem[lang]}: ${s.templates.premiumList.slice(0, 8).map((t) => `${t.name} ${rupees(t.pricePaise)}`).join(", ")}${s.templates.premiumList.length > 8 ? "…" : ""}`); };
  const cnt = () => { if (s.templates) out.push(LBL.count[lang].replace("{f}", String(s.templates.free)).replace("{p}", String(s.templates.premium))); };
  const rates = (n: number) => { if (s.rates?.length) out.push(`${LBL.rates[lang]}: ${s.rates.slice(0, n).map((r) => `${r.paper}${r.classifiedFromRs !== null ? ` ${LBL.cls[lang]} ₹${r.classifiedFromRs}` : ""}${r.displayPerSqCmRs !== null ? ` ${LBL.disp[lang]} ₹${r.displayPerSqCmRs}/cm²` : ""}`).join("; ")}`); };
  if (id === "rates") { cnt(); prem(); rates(5); }
  else if (id === "unlock") { prem(); }
  else if (id === "free") { cnt(); prem(); }
  else if (id === "book") rates(5);
  else if (id === "agency") { if (s.agencyDefaultPercent !== null) out.push(`${LBL.agency[lang]}: ${s.agencyDefaultPercent}%`); if (s.user?.agency) out.push(`${LBL.mine[lang]}: ${s.user.agency.status}${s.user.agency.status === "approved" ? `, ${s.user.agency.offerPercent}%` : ""}`); }
  return out.length ? `\n\n${out.join("\n")}` : "";
}
const P1 = COMPANY.phones[0].display, MAIL = COMPANY.email;

// Idle speech bubbles and the opening line stay in English on purpose.
export const NUDGES = [
  "Hi, I'm Robo Assistant! Need help with your Wallet, Studio cards, or Newspaper ads? Click me anytime.",
  "I'm Robo Assistant — ask me anything about wallet balance, template unlocks, or booking an ad!",
  "Have a question about the site or your wallet? Click me, I'm here to assist you!",
];
export const GUIDE_GREETING = (balance: string | null) => `Hi, I'm Robo Assistant 🤖, your guide to the AI Ad Manager. Ask me about your wallet, the Invitation & Greeting Studio, newspaper ad booking, or Agency accounts. You can write to me in English, മലയാളം, Manglish, हिन्दी or தமிழ், and I'll reply in the same language.${balance ? ` Your wallet balance is ${balance}.` : ""}`;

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
  { id: "balance", keys: ["my balance", "wallet balance", "balance", "how much money", "money left", "funds", "ബാലൻസ്", "ബാലന്‍സ്", "ബാലൻസ", "ബാക്കി", "ബാലന്സ്", "balans", "baaki", "shesham", "बैलेंस", "बैलन्स", "शेष", "இருப்பு", "பேலன்ஸ்", "बकाया"],
    t: (c) => {
      const b = c.balancePaise !== null ? rupees(c.balancePaise) : null;
      return b ? {
        en: `Your wallet balance is ${b}. Tap the balance in the top bar, or open the Wallet page, to see your passbook with every credit and spend.`,
        ml: `നിങ്ങളുടെ വാലറ്റ് ബാലൻസ് ${b} ആണ്. ടോപ്പ് ബാറിലെ ബാലൻസിൽ ടാപ്പ് ചെയ്താൽ (അല്ലെങ്കിൽ Wallet പേജ് തുറന്നാൽ) ഓരോ ക്രെഡിറ്റും ചെലവും കാണാം.`,
        mg: `Ningalude wallet balance ${b} aanu. Top bar-ile balance-il tap cheythaal (allenkil Wallet page thurannaal) ellaa credit-um chelavum kaanaam.`,
        hi: `आपके वॉलेट का बैलेंस ${b} है। टॉप बार में बैलेंस पर टैप करें या Wallet पेज खोलें, वहाँ हर जमा और खर्च दिखेगा।`,
        hg: `Aapke wallet ka balance ${b} hai. Top bar mein balance par tap karein ya Wallet page kholein, wahan har credit aur kharch dikhega.`,
        ta: `உங்கள் வாலெட் இருப்பு ${b}. மேல் பட்டியில் உள்ள இருப்பைத் தட்டினால் அல்லது Wallet பக்கத்தைத் திறந்தால் ஒவ்வொரு வரவு செலவையும் காணலாம்.`,
      } : c.signedIn ? {
        en: "I couldn't load your balance just now. Open the Wallet page from the top bar to see it.",
        ml: "ബാലൻസ് ഇപ്പോൾ ലോഡ് ചെയ്യാൻ കഴിഞ്ഞില്ല. ടോപ്പ് ബാറിലെ Wallet പേജ് തുറന്ന് നോക്കൂ.",
        mg: "Balance ippol load cheyyaan kazhinjilla. Top bar-ile Wallet page thurannu nokkoo.",
        hi: "अभी बैलेंस लोड नहीं हो सका। टॉप बार से Wallet पेज खोलकर देखें।",
        hg: "Abhi balance load nahi ho paya. Top bar se Wallet page kholkar dekhein.",
        ta: "இருப்பை இப்போது ஏற்ற முடியவில்லை. மேல் பட்டியில் உள்ள Wallet பக்கத்தைத் திறந்து பாருங்கள்.",
      } : {
        en: "Sign in to see your wallet balance. After signing in, it appears as a coin chip in the top bar.",
        ml: "വാലറ്റ് ബാലൻസ് കാണാൻ സൈൻ ഇൻ ചെയ്യൂ. സൈൻ ഇൻ ചെയ്താൽ ടോപ്പ് ബാറിൽ ഒരു കോയിൻ ചിപ്പായി കാണിക്കും.",
        mg: "Wallet balance kaanaan sign in cheyyoo. Sign in cheythaal top bar-il oru coin chip aayi kaanikkum.",
        hi: "वॉलेट बैलेंस देखने के लिए साइन इन करें। साइन इन के बाद यह टॉप बार में सिक्के के चिप के रूप में दिखेगा।",
        hg: "Wallet balance dekhne ke liye sign in karein. Sign in ke baad yeh top bar mein coin chip ke roop mein dikhega.",
        ta: "வாலெட் இருப்பைப் பார்க்க உள்நுழையுங்கள். உள்நுழைந்த பின் மேல் பட்டியில் நாணய சிப்பாகத் தெரியும்.",
      };
    } },
  { id: "addmoney", keys: ["add money", "top up", "topup", "top-up", "recharge", "add funds", "load wallet", "deposit", "add balance", "buy credits", "no balance", "insufficient", "low balance", "add cash", "പണം ആഡ്", "പണം ചേർക്ക", "ടോപ്പ് അപ്പ്", "റീചാർജ്", "ക്യാഷ് ആഡ്", "cash add", "paisa add", "पैसे जोड़", "पैसे डाल", "रिचार्ज", "टॉप अप", "पैसा डाल", "ரீசார்ஜ்", "பணம் சேர்", "டாப் அப்", "paise dalna", "paise jodna", "paise daalna", "recharge karna", "cash engane add", "engane add cheyyam", "add cheyyam", "add cheyyan", "cash add cheyyam", "kaise dalna", "kaise jodna", "kaise jodein", "kaise daalna", "पैसे कैसे जोड़", "पैसे कैसे डाल", "பணம் எப்படி சேர்", "பணம் எப்படி போட"],
    human: true,
    t: () => ({
      en: `To add money, open the Wallet page and tap Add Money. If instant top-ups aren't enabled for your account yet, contact support and our team will credit your wallet: WhatsApp or call ${P1}, or email ${MAIL}. Your balance updates in the top bar right after.`,
      ml: `പണം ചേർക്കാൻ Wallet പേജ് തുറന്ന് Add Money ടാപ്പ് ചെയ്യൂ. നിങ്ങളുടെ അക്കൗണ്ടിൽ ഇൻസ്റ്റന്റ് ടോപ്പ്-അപ്പ് ഇല്ലെങ്കിൽ സപ്പോർട്ടിനെ ബന്ധപ്പെടൂ, ഞങ്ങളുടെ ടീം വാലറ്റിൽ ക്രെഡിറ്റ് ചെയ്യും: ${P1} (WhatsApp/ഫോൺ) അല്ലെങ്കിൽ ${MAIL}. ബാലൻസ് ടോപ്പ് ബാറിൽ ഉടൻ അപ്ഡേറ്റ് ആകും.`,
      mg: `Cash add cheyyaan Wallet page thurannu Add Money tap cheyyoo. Ningalude account-il instant top-up illenkil support-ine bandhappedoo, njangalude team wallet-il credit cheyyum: ${P1} (WhatsApp/phone) allenkil ${MAIL}. Balance top bar-il udan update aakum.`,
      hi: `पैसे जोड़ने के लिए Wallet पेज खोलें और Add Money दबाएँ। अगर आपके अकाउंट पर इंस्टेंट टॉप-अप चालू नहीं है तो सपोर्ट से संपर्क करें, हमारी टीम वॉलेट में क्रेडिट कर देगी: ${P1} (WhatsApp/फोन) या ${MAIL}। बैलेंस तुरंत टॉप बार में अपडेट हो जाएगा।`,
      hg: `Paise jodne ke liye Wallet page kholein aur Add Money dabayein. Agar aapke account par instant top-up chalu nahi hai to support se sampark karein, hamari team wallet mein credit kar degi: ${P1} (WhatsApp/phone) ya ${MAIL}. Balance turant top bar mein update ho jayega.`,
      ta: `பணம் சேர்க்க Wallet பக்கத்தைத் திறந்து Add Money தட்டுங்கள். உங்கள் கணக்கில் உடனடி டாப்-அப் இயக்கப்படவில்லை என்றால் ஆதரவைத் தொடர்பு கொள்ளுங்கள், எங்கள் குழு வாலெட்டில் வரவு வைக்கும்: ${P1} (WhatsApp/தொலைபேசி) அல்லது ${MAIL}. இருப்பு மேல் பட்டியில் உடனே புதுப்பிக்கப்படும்.`,
    }) },
  { id: "rates", keys: ["rates", "pricing", "price", "prices", "how much", "cost", "charge", "charges", "fee", "per card", "per video", "per guest", "rupee", "വില", "നിരക്ക്", "എത്ര രൂപ", "എത്രയാ", "ചാർജ്", "ethra roopa", "ethra aakum", "ethra aavum", "ethraya", "vila", "nirakku", "कीमत", "दाम", "कितना", "कितने", "शुल्क", "रेट", "kitna", "kitne", "kimat", "daam", "rate kya", "விலை", "கட்டணம்", "எவ்வளவு"],
    t: (c) => ({
      en: `Studio pricing 💰: ${img(c)} per image card and ${vid(c)} per video greeting, charged per guest when a message is queued for WhatsApp. Premium templates are a one-time ${unl(c)} unlock (some templates have their own price) and stay unlocked for your account. Your own custom uploads are free. If a WhatsApp dispatch fails, the amount is refunded to your wallet automatically. Newspaper ad prices come from the Rate Cards.`,
      ml: `സ്റ്റുഡിയോ നിരക്കുകൾ 💰: ഇമേജ് കാർഡിന് ${img(c)}, വീഡിയോ ഗ്രീറ്റിംഗിന് ${vid(c)} (ഓരോ ഗസ്റ്റിനും, WhatsApp-ലേക്ക് ക്യൂ ചെയ്യുമ്പോൾ). പ്രീമിയം ടെംപ്ലേറ്റ് ഒറ്റത്തവണ ${unl(c)} അൺലോക്ക് (ചിലതിന് പ്രത്യേക വില), പിന്നീട് നിങ്ങളുടെ അക്കൗണ്ടിൽ എപ്പോഴും അൺലോക്ക് ആയിരിക്കും. സ്വന്തം ഡിസൈൻ അപ്‌ലോഡ് സൗജന്യം. WhatsApp അയക്കൽ പരാജയപ്പെട്ടാൽ തുക സ്വയമേവ വാലറ്റിൽ തിരികെ ലഭിക്കും. പത്രപ്പരസ്യ നിരക്കുകൾ Rate Cards-ൽ കാണാം.`,
      mg: `Studio nirakkukal 💰: image card-inu ${img(c)}, video greeting-inu ${vid(c)} (oro guest-inum, WhatsApp-lekku queue cheyyumbol). Premium template oru-thavana ${unl(c)} unlock (chilathinu prathyeka vila), pinne ningalude account-il eppozhum unlock aayirikkum. Swantham design upload free aanu. WhatsApp ayakkal parajayappettaal thuka thaanaayi wallet-il thirike kittum. Newspaper ad nirakkukal Rate Cards-il kaanam.`,
      hi: `स्टूडियो की कीमतें 💰: इमेज कार्ड ${img(c)} और वीडियो ग्रीटिंग ${vid(c)} प्रति मेहमान, जब संदेश WhatsApp के लिए कतार में जाता है। प्रीमियम टेम्पलेट एक बार ${unl(c)} देकर अनलॉक होता है (कुछ टेम्पलेट की अपनी कीमत है) और आपके अकाउंट में हमेशा अनलॉक रहता है। अपने अपलोड किए डिज़ाइन मुफ़्त हैं। WhatsApp भेजना विफल हो तो रकम अपने-आप वॉलेट में वापस आ जाती है। अखबार विज्ञापन की दरें Rate Cards में हैं।`,
      hg: `Studio ki keematein 💰: image card ${img(c)} aur video greeting ${vid(c)} per guest, jab message WhatsApp ke liye queue hota hai. Premium template ek baar ${unl(c)} dekar unlock hota hai (kuch templates ka apna price hai) aur aapke account mein hamesha unlock rehta hai. Apne upload kiye design free hain. WhatsApp dispatch fail ho to amount apne-aap wallet mein wapas aa jata hai. Newspaper ad ke rates Rate Cards mein hain.`,
      ta: `ஸ்டூடியோ கட்டணங்கள் 💰: பட அட்டைக்கு ${img(c)}, வீடியோ வாழ்த்துக்கு ${vid(c)} (ஒவ்வொரு விருந்தினருக்கும், செய்தி WhatsApp-க்கு வரிசையில் சேரும்போது). பிரீமியம் டெம்ப்ளேட் ஒருமுறை ${unl(c)} செலுத்தி திறக்கலாம் (சிலவற்றுக்குத் தனி விலை), பின்னர் உங்கள் கணக்கில் எப்போதும் திறந்திருக்கும். சொந்த வடிவமைப்பு பதிவேற்றம் இலவசம். WhatsApp அனுப்புதல் தோல்வியடைந்தால் தொகை தானாக வாலெட்டுக்குத் திரும்பும். செய்தித்தாள் விளம்பர விலைகள் Rate Cards-ல் உள்ளன.`,
    }) },
  { id: "wallet", keys: ["wallet", "how does the wallet work", "how wallet works", "passbook", "wallet work", "coins", "credits", "വാലറ്റ്", "വാലെറ്റ്", "walet", "walletil", "waletil", "वॉलेट", "वालेट", "வாலெட்", "வாலட்"],
    t: (c) => {
      const b = c.balancePaise !== null ? rupees(c.balancePaise) : null;
      return {
        en: `The wallet 🪙 is your prepaid balance for the Studio and bookings. Add money once, then every card or video you send is deducted per guest (${img(c)} image, ${vid(c)} video), and premium templates cost a one-time ${unl(c)}. Your balance is never negative, every change is in your passbook, and failed WhatsApp sends are refunded automatically.${b ? ` Right now you have ${b}.` : ""}`,
        ml: `വാലറ്റ് 🪙 സ്റ്റുഡിയോയ്ക്കും ബുക്കിംഗിനുമുള്ള നിങ്ങളുടെ പ്രീപെയ്ഡ് ബാലൻസാണ്. ഒരിക്കൽ പണം ചേർത്താൽ, അയക്കുന്ന ഓരോ കാർഡിനും വീഡിയോയ്ക്കും ഓരോ ഗസ്റ്റിനും തുക കുറയും (ഇമേജ് ${img(c)}, വീഡിയോ ${vid(c)}); പ്രീമിയം ടെംപ്ലേറ്റിന് ഒറ്റത്തവണ ${unl(c)}. ബാലൻസ് ഒരിക്കലും മൈനസ് ആകില്ല, ഓരോ മാറ്റവും പാസ്ബുക്കിൽ കാണാം, WhatsApp അയക്കൽ പരാജയപ്പെട്ടാൽ തുക സ്വയമേവ തിരികെ ലഭിക്കും.${b ? ` ഇപ്പോൾ നിങ്ങളുടെ ബാലൻസ് ${b}.` : ""}`,
        mg: `Wallet 🪙 studio-kkum booking-inumulla ningalude prepaid balance aanu. Orikkal cash add cheythaal, ayakkunna oro card-inum video-ykkum oro guest-inum thuka kurayum (image ${img(c)}, video ${vid(c)}); premium template-inu oru-thavana ${unl(c)}. Balance orikkalum minus aakilla, oro maattavum passbook-il kaanam, WhatsApp ayakkal parajayappettaal thuka thaanaayi thirike kittum.${b ? ` Ippol ningalude balance ${b}.` : ""}`,
        hi: `वॉलेट 🪙 स्टूडियो और बुकिंग के लिए आपका प्रीपेड बैलेंस है। एक बार पैसे जोड़ें, फिर भेजे गए हर कार्ड या वीडियो पर प्रति मेहमान रकम कटती है (इमेज ${img(c)}, वीडियो ${vid(c)}), और प्रीमियम टेम्पलेट का एक बार ${unl(c)}। बैलेंस कभी माइनस नहीं होता, हर बदलाव पासबुक में दिखता है, और असफल WhatsApp भेजने की रकम अपने-आप लौट आती है।${b ? ` अभी आपके पास ${b} हैं।` : ""}`,
        hg: `Wallet 🪙 studio aur booking ke liye aapka prepaid balance hai. Ek baar paise jodein, phir bheje gaye har card ya video par per guest amount katta hai (image ${img(c)}, video ${vid(c)}), aur premium template ka ek baar ${unl(c)}. Balance kabhi minus nahi hota, har badlav passbook mein dikhta hai, aur fail hue WhatsApp send ka amount apne-aap wapas aa jata hai.${b ? ` Abhi aapke paas ${b} hain.` : ""}`,
        ta: `வாலெட் 🪙 என்பது ஸ்டூடியோ மற்றும் முன்பதிவுக்கான உங்கள் முன்கட்டண இருப்பு. ஒருமுறை பணம் சேர்த்தால், அனுப்பும் ஒவ்வொரு அட்டை/வீடியோவுக்கும் ஒவ்வொரு விருந்தினருக்கும் தொகை கழிக்கப்படும் (படம் ${img(c)}, வீடியோ ${vid(c)}); பிரீமியம் டெம்ப்ளேட்டுக்கு ஒருமுறை ${unl(c)}. இருப்பு ஒருபோதும் எதிர்மறையாகாது, ஒவ்வொரு மாற்றமும் பாஸ்புக்கில் தெரியும், தோல்வியடைந்த WhatsApp அனுப்புதலின் தொகை தானாகத் திரும்பும்.${b ? ` இப்போது உங்களிடம் ${b} உள்ளது.` : ""}`,
      };
    } },
  { id: "refund", keys: ["refund", "refunded", "failed", "failure", "didn't send", "not delivered", "money back", "deducted", "charged twice", "റീഫണ്ട്", "തിരികെ കിട്ട", "പരാജയ", "കട്ട് ആയി", "refund kittum", "thirike kittum", "paisa katt", "रिफंड", "पैसे वापस", "कट गए", "रकम वापस", "refund milega", "பணம் திரும்ப", "ரீஃபண்ட்"],
    t: () => ({
      en: "Refunds ↩️: if WhatsApp dispatch fails for a guest, the amount charged for that guest is returned to your wallet automatically and shows in your passbook as a refund. If you see a charge you don't understand, send us the details on WhatsApp and we'll check it.",
      ml: "റീഫണ്ട് ↩️: ഒരു ഗസ്റ്റിന് WhatsApp അയക്കൽ പരാജയപ്പെട്ടാൽ ആ ഗസ്റ്റിനായി കുറച്ച തുക സ്വയമേവ വാലറ്റിൽ തിരികെ വരും, പാസ്ബുക്കിൽ റീഫണ്ട് ആയി കാണിക്കും. മനസ്സിലാകാത്ത ഒരു ചാർജ് കണ്ടാൽ വിശദാംശങ്ങൾ WhatsApp-ൽ അയക്കൂ, ഞങ്ങൾ പരിശോധിക്കാം.",
      mg: "Refund ↩️: oru guest-inu WhatsApp ayakkal parajayappettaal aa guest-inaayi kuraccha thuka thaanaayi wallet-il thirike varum, passbook-il refund aayi kaanikkum. Manasilaakaattha oru charge kandaal vivarangal WhatsApp-il ayakkoo, njangal parishodhikkaam.",
      hi: "रिफंड ↩️: अगर किसी मेहमान के लिए WhatsApp भेजना विफल हो जाए तो उस मेहमान के लिए कटी रकम अपने-आप आपके वॉलेट में लौट आती है और पासबुक में रिफंड के रूप में दिखती है। कोई चार्ज समझ न आए तो विवरण WhatsApp पर भेजें, हम जाँच करेंगे।",
      hg: "Refund ↩️: agar kisi guest ke liye WhatsApp send fail ho jaye to us guest ke liye kati hui amount apne-aap aapke wallet mein wapas aa jati hai aur passbook mein refund ke roop mein dikhti hai. Koi charge samajh na aaye to details WhatsApp par bhejein, hum check karenge.",
      ta: "திரும்பப் பெறுதல் ↩️: ஒரு விருந்தினருக்கு WhatsApp அனுப்புதல் தோல்வியடைந்தால், அந்த விருந்தினருக்காகக் கழித்த தொகை தானாக உங்கள் வாலெட்டுக்குத் திரும்பி, பாஸ்புக்கில் ரீஃபண்டாகத் தெரியும். புரியாத கட்டணம் இருந்தால் விவரங்களை WhatsApp-ல் அனுப்புங்கள், நாங்கள் சரிபார்க்கிறோம்.",
    }), human: true },
  { id: "unlock", keys: ["unlock", "premium", "premium template", "locked", "unlock template", "paid template", "lifetime", "one-time", "അൺലോക്ക്", "പ്രീമിയം", "unlock cheyyam", "unlock engane", "अनलॉक", "प्रीमियम", "अनलॉक कैसे", "அன்லாக்", "பிரீமியம்", "unlock karna"],
    t: (c) => ({
      en: `Premium templates ✨: you can preview and customise a premium template for free. To generate or send with it, tap Unlock (a one-time ${unl(c)} from your wallet). It then stays unlocked for your account forever. Free templates need no unlock. If your balance is short, you'll be asked to add money first.`,
      ml: `പ്രീമിയം ടെംപ്ലേറ്റ് ✨: പ്രീമിയം ടെംപ്ലേറ്റ് സൗജന്യമായി പ്രിവ്യൂ ചെയ്യാനും എഡിറ്റ് ചെയ്യാനും കഴിയും. ജനറേറ്റ് ചെയ്യാനോ അയക്കാനോ Unlock ടാപ്പ് ചെയ്യൂ (വാലറ്റിൽ നിന്ന് ഒറ്റത്തവണ ${unl(c)}). പിന്നീട് നിങ്ങളുടെ അക്കൗണ്ടിൽ എന്നും അൺലോക്ക് ആയിരിക്കും. ഫ്രീ ടെംപ്ലേറ്റിന് അൺലോക്ക് വേണ്ട. ബാലൻസ് കുറവാണെങ്കിൽ ആദ്യം പണം ചേർക്കാൻ പറയും.`,
      mg: `Premium template ✨: premium template free aayi preview cheyyaanum edit cheyyaanum kazhiyum. Generate cheyyaanoo ayakkaanoo Unlock tap cheyyoo (wallet-il ninnu oru-thavana ${unl(c)}). Pinne ningalude account-il ennum unlock aayirikkum. Free template-inu unlock venda. Balance kuravaanenkil aadyam cash add cheyyaan parayum.`,
      hi: `प्रीमियम टेम्पलेट ✨: प्रीमियम टेम्पलेट का प्रिव्यू और एडिट मुफ़्त है। जनरेट या भेजने के लिए Unlock दबाएँ (वॉलेट से एक बार ${unl(c)})। उसके बाद वह आपके अकाउंट में हमेशा अनलॉक रहता है। फ्री टेम्पलेट को अनलॉक की ज़रूरत नहीं। बैलेंस कम हो तो पहले पैसे जोड़ने को कहा जाएगा।`,
      hg: `Premium template ✨: premium template ka preview aur edit free hai. Generate ya send karne ke liye Unlock dabayein (wallet se ek baar ${unl(c)}). Uske baad woh aapke account mein hamesha unlock rehta hai. Free template ko unlock ki zarurat nahi. Balance kam ho to pehle paise jodne ko kaha jayega.`,
      ta: `பிரீமியம் டெம்ப்ளேட் ✨: பிரீமியம் டெம்ப்ளேட்டை இலவசமாக முன்னோட்டம் பார்க்கவும் திருத்தவும் முடியும். உருவாக்க அல்லது அனுப்ப Unlock தட்டுங்கள் (வாலெட்டில் இருந்து ஒருமுறை ${unl(c)}). பின்னர் உங்கள் கணக்கில் என்றும் திறந்திருக்கும். இலவச டெம்ப்ளேட்டுக்குத் திறக்கத் தேவையில்லை. இருப்பு குறைவாக இருந்தால் முதலில் பணம் சேர்க்கச் சொல்வோம்.`,
    }) },
  { id: "free", keys: ["free template", "free templates", "free vs premium", "which template", "choose template", "pick template", "template", "templates", "custom upload", "upload template", "ടെംപ്ലേറ്റ്", "ടെമ്പ്ലേറ്റ്", "template engane", "टेम्पलेट", "டெம்ப்ளேட்"],
    t: () => ({
      en: "Templates 🎨: pick one from the template list in the Invitation / Greeting Studio. Badges show which are Free and which are Premium. You can also upload your own design, which is free to use. Use the filters to narrow by occasion (wedding, birthday, festival and more).",
      ml: "ടെംപ്ലേറ്റുകൾ 🎨: Invitation / Greeting സ്റ്റുഡിയോയിലെ ടെംപ്ലേറ്റ് ലിസ്റ്റിൽ നിന്ന് ഒന്ന് തിരഞ്ഞെടുക്കൂ. ഏതൊക്കെ Free, ഏതൊക്കെ Premium എന്ന് ബാഡ്ജുകൾ കാണിക്കും. സ്വന്തം ഡിസൈനും അപ്‌ലോഡ് ചെയ്യാം, അത് സൗജന്യമാണ്. അവസരം (വിവാഹം, ജന്മദിനം, ഉത്സവം തുടങ്ങിയവ) അനുസരിച്ച് ഫിൽട്ടർ ചെയ്യാം.",
      mg: "Template-ukal 🎨: Invitation / Greeting studio-yile template list-il ninnu onnu select cheyyoo. Ethokke Free, ethokke Premium ennu badge-ukal kaanikkum. Swantham design-um upload cheyyaam, athu free aanu. Occasion (vivaaham, janmadinam, uthsavam thudangiyava) anusarichu filter cheyyaam.",
    }) },
  { id: "textedit", keys: ["edit text", "delete text", "remove text", "text layer", "text layers", "text box", "drag text", "move text", "your text", "custom text", "add text", "delete layer", "remove layer", "ടെക്സ്റ്റ്", "ടെക്സ്റ്റ് ഡിലീറ്റ്", "ടെക്സ്റ്റ് എഡിറ്റ്", "text delete", "text edit", "text maattam", "text maattaam", "text maattuka"],
    t: () => ({
      en: "Text layers ✍️: click '+ Add Text Box' to add a line, then click it on the card to select it. Drag to move, and use the panel to change the text, font, colour and size. To delete, press Delete or Backspace (when you're not typing in a field), or use the Delete button. Built-in sections can be removed the same way and brought back with 'Restore'. In the Fullscreen Editor, the left sidebar lists every text layer with Select and Delete buttons.",
      ml: "ടെക്സ്റ്റ് ലെയറുകൾ ✍️: '+ Add Text Box' ക്ലിക്ക് ചെയ്ത് ഒരു വരി ചേർക്കൂ, എന്നിട്ട് കാർഡിൽ അതിൽ ക്ലിക്ക് ചെയ്ത് സെലക്ട് ചെയ്യൂ. വലിച്ച് നീക്കാം; ടെക്സ്റ്റ്, ഫോണ്ട്, നിറം, വലിപ്പം എന്നിവ പാനലിൽ മാറ്റാം. ഡിലീറ്റ് ചെയ്യാൻ Delete / Backspace അമർത്തൂ (ഒരു ഫീൽഡിൽ ടൈപ്പ് ചെയ്യുമ്പോൾ അല്ലാതെ) അല്ലെങ്കിൽ Delete ബട്ടൺ ഉപയോഗിക്കൂ. ബിൽറ്റ്-ഇൻ ഭാഗങ്ങളും ഇതേപോലെ നീക്കാം, 'Restore' കൊണ്ട് തിരികെ കൊണ്ടുവരാം. Fullscreen Editor-ൽ ഇടത് സൈഡ്ബാറിൽ എല്ലാ ടെക്സ്റ്റ് ലെയറുകളും Select, Delete ബട്ടണുകളോടെ കാണാം.",
      mg: "Text layer-ukal ✍️: '+ Add Text Box' click cheythu oru vari cherkkoo, ennittu card-il athil click cheythu select cheyyoo. Valichu neekkaam; text, font, niram, valippam ennivayum panel-il maattaam. Delete cheyyaan Delete / Backspace amartoo (oru field-il type cheyyumbol allaathe) allenkil Delete button upayogikkoo. Built-in bhaagangalum ithepole neekkaam, 'Restore' kondu thirike kondu varaam. Fullscreen Editor-il idathu sidebar-il ellaa text layer-um Select, Delete button-ukalode kaanaam.",
    }) },
  { id: "fullscreen", keys: ["fullscreen", "full screen", "enlarge", "big editor", "canvas editor", "fullscreen editor", "ഫുൾസ്ക്രീൻ", "ഫുൾ സ്ക്രീൻ", "एनलार्ज", "फुलस्क्रीन"],
    t: () => ({
      en: "Fullscreen Editor 🖥️: tap Enlarge on the preview to edit on a big canvas. Add text, images and elements, drag and resize them, and see layers listed in the sidebar. Changes appear in the normal preview and in the cards that get sent. Esc deselects, then exits; Ctrl/Cmd+Z undoes.",
      ml: "ഫുൾസ്ക്രീൻ എഡിറ്റർ 🖥️: പ്രിവ്യൂവിലെ Enlarge ടാപ്പ് ചെയ്താൽ വലിയ കാൻവാസിൽ എഡിറ്റ് ചെയ്യാം. ടെക്സ്റ്റ്, ചിത്രങ്ങൾ, എലമെന്റുകൾ ചേർക്കാം, വലിച്ച് നീക്കാനും വലിപ്പം മാറ്റാനും കഴിയും; ലെയറുകൾ സൈഡ്ബാറിൽ കാണാം. മാറ്റങ്ങൾ സാധാരണ പ്രിവ്യൂവിലും അയക്കുന്ന കാർഡുകളിലും ദൃശ്യമാകും. Esc ഡിസെലക്ട് ചെയ്യും, വീണ്ടും അമർത്തിയാൽ പുറത്തുകടക്കും; Ctrl/Cmd+Z അൺഡു.",
      mg: "Fullscreen Editor 🖥️: preview-ile Enlarge tap cheythaal valiya canvas-il edit cheyyaam. Text, chithrangal, element-ukal cherkkaam, valichu neekkaanum valippam maattaanum kazhiyum; layer-ukal sidebar-il kaanaam. Maattangal saadharana preview-ilum ayakkunna card-ukalilum drishyamaakum. Esc deselect cheyyum, veendum amartiyaal purathukadakkum; Ctrl/Cmd+Z undo.",
    }) },
  { id: "guests", keys: ["add guests", "guest", "guests", "csv", "bulk", "upload guests", "paste", "contacts", "phone numbers", "100 guests", "many guests", "send cards", "send to guests", "ഗസ്റ്റ്", "അതിഥി", "അതിഥികൾ", "guest add", "guests add", "guestine", "मेहमान", "अतिथि", "விருந்தினர்"],
    t: () => ({
      en: "Guests 👥: add them one at a time, upload a CSV (name and phone), or paste a list. Then tap Generate to preview each personalised card, and Send to queue them on WhatsApp through the Waau Panel. Each guest is charged from your wallet when their message is queued, and refunded if it fails.",
      ml: "ഗസ്റ്റുകൾ 👥: ഓരോരുത്തരെ ആയി ചേർക്കാം, CSV (പേരും ഫോണും) അപ്‌ലോഡ് ചെയ്യാം, അല്ലെങ്കിൽ ലിസ്റ്റ് പേസ്റ്റ് ചെയ്യാം. പിന്നെ Generate ടാപ്പ് ചെയ്ത് ഓരോ കാർഡും പ്രിവ്യൂ ചെയ്യൂ, Send ടാപ്പ് ചെയ്ത് Waau Panel വഴി WhatsApp-ൽ ക്യൂ ചെയ്യൂ. ഓരോ ഗസ്റ്റിന്റെയും സന്ദേശം ക്യൂ ചെയ്യുമ്പോൾ വാലറ്റിൽ നിന്ന് തുക കുറയും, പരാജയപ്പെട്ടാൽ തിരികെ ലഭിക്കും.",
      mg: "Guest-ukal 👥: oro aale aayi cherkkaam, CSV (perum phone-um) upload cheyyaam, allenkil list paste cheyyaam. Pinne Generate tap cheythu oro card-um preview cheyyoo, Send tap cheythu Waau Panel vazhi WhatsApp-il queue cheyyoo. Oro guest-inteyum sandesham queue cheyyumbol wallet-il ninnu thuka kurayum, parajayappettaal thirike kittum.",
    }) },
  { id: "send", keys: ["send", "whatsapp", "waau", "waau panel", "dispatch", "deliver", "queue", "അയക്ക", "വാട്സ്ആപ്പ്", "ayakkam", "ayakkan", "ayakkaam", "ayakkaan", "ayakkuka", "भेजना", "भेजें", "भेजो", "bhejna", "அனுப்ப"],
    t: () => ({
      en: "Sending 📲: the Studio queues your cards or videos to WhatsApp through the Waau Panel. You'll see each guest's status as it goes. Make sure the template is unlocked (if premium) and your wallet has enough balance for the guests you selected.",
      ml: "അയക്കൽ 📲: സ്റ്റുഡിയോ നിങ്ങളുടെ കാർഡുകളോ വീഡിയോകളോ Waau Panel വഴി WhatsApp-ലേക്ക് ക്യൂ ചെയ്യും. ഓരോ ഗസ്റ്റിന്റെയും സ്റ്റാറ്റസ് അപ്പപ്പോൾ കാണാം. ടെംപ്ലേറ്റ് അൺലോക്ക് ആണെന്നും (പ്രീമിയം ആണെങ്കിൽ) തിരഞ്ഞെടുത്ത ഗസ്റ്റുകൾക്ക് വാലറ്റിൽ മതിയായ ബാലൻസ് ഉണ്ടെന്നും ഉറപ്പാക്കൂ.",
      mg: "Ayakkal 📲: studio ningalude card-ukalo video-kalo Waau Panel vazhi WhatsApp-lekku queue cheyyum. Oro guest-inteyum status appozhappol kaanaam. Template unlock aanennum (premium aanenkil) thiranjeduttha guest-ukalkku wallet-il mathiyaaya balance undennum urappaakkoo.",
    }) },
  { id: "studio", keys: ["studio", "invitation", "invitation card", "greeting", "greeting card", "video greeting", "wedding card", "create card", "make card", "ക്ഷണക്കത്ത്", "ഗ്രീറ്റിംഗ്", "വെഡിംഗ് കാർഡ്", "invitation engane", "आमंत्रण", "निमंत्रण", "ग्रीटिंग", "அழைப்பிதழ்", "வாழ்த்து"],
    t: () => ({
      en: "The Invitation & Greeting Studio 💌: choose Invitation or Greeting, pick a template, fill in the details, style the text (font, colour, animation), add your logo or photos, then add guests and send over WhatsApp. Greetings can also be made as short videos.",
      ml: "ഇൻവിറ്റേഷൻ & ഗ്രീറ്റിംഗ് സ്റ്റുഡിയോ 💌: Invitation അല്ലെങ്കിൽ Greeting തിരഞ്ഞെടുക്കൂ, ടെംപ്ലേറ്റ് എടുക്കൂ, വിവരങ്ങൾ നൽകൂ, ടെക്സ്റ്റ് സ്റ്റൈൽ ചെയ്യൂ (ഫോണ്ട്, നിറം, ആനിമേഷൻ), ലോഗോയോ ഫോട്ടോയോ ചേർക്കൂ, പിന്നെ ഗസ്റ്റുകളെ ചേർത്ത് WhatsApp വഴി അയക്കൂ. ഗ്രീറ്റിംഗുകൾ ചെറിയ വീഡിയോ ആയും ഉണ്ടാക്കാം.",
      mg: "Invitation & Greeting Studio 💌: Invitation allenkil Greeting thiranjedukkoo, template edukkoo, vivarangal nalkoo, text style cheyyoo (font, niram, animation), logo-yo photo-yo cherkkoo, pinne guest-ukale cherthu WhatsApp vazhi ayakkoo. Greeting-ukal cheriya video aayum undaakkaam.",
    }) },
  { id: "book", keys: ["book", "booking", "book ad", "newspaper", "newspaper ad", "advertise", "advertisement", "place ad", "publish ad", "rate card", "rate cards", "publication", "edition", "ad size", "design", "പരസ്യം", "പത്രപ്പരസ്യം", "പത്രം", "ബുക്ക്", "ബുക്കിംഗ്", "book cheyyam", "book cheyyan", "book engane", "parasyam", "patram", "बुक", "विज्ञापन", "अखबार", "समाचार पत्र", "बुकिंग", "விளம்பரம்", "செய்தித்தாள்", "முன்பதிவு", "book karna", "ad book"],
    t: () => ({
      en: "Booking a newspaper ad 📰: 1) Browse the Rate Cards, then open Book. 2) Choose the publication, edition and ad type or size. 3) Write your ad, upload a design, or generate one. 4) Pick your release dates. 5) Review the price and pay. Agencies see their offer discount on the review step. Save as an Ad Draft any time and finish later.",
      ml: "പത്രപ്പരസ്യം ബുക്ക് ചെയ്യാൻ 📰: 1) Rate Cards നോക്കി Book തുറക്കൂ. 2) പത്രം, എഡിഷൻ, പരസ്യ തരം/സൈസ് തിരഞ്ഞെടുക്കൂ. 3) പരസ്യം എഴുതൂ, ഡിസൈൻ അപ്‌ലോഡ് ചെയ്യൂ, അല്ലെങ്കിൽ ജനറേറ്റ് ചെയ്യൂ. 4) റിലീസ് തീയതികൾ തിരഞ്ഞെടുക്കൂ. 5) വില പരിശോധിച്ച് പണമടയ്ക്കൂ. ഏജൻസികൾക്ക് റിവ്യൂ ഘട്ടത്തിൽ ഓഫർ ഡിസ്കൗണ്ട് കാണാം. എപ്പോൾ വേണമെങ്കിലും Ad Draft ആയി സേവ് ചെയ്ത് പിന്നീട് തുടരാം.",
      mg: "Newspaper ad book cheyyaan 📰: 1) Rate Cards nokki Book thurakkoo. 2) Paper, edition, ad type/size thiranjedukkoo. 3) Ad ezhuthoo, design upload cheyyoo, allenkil generate cheyyoo. 4) Release theeyathikal thiranjedukkoo. 5) Vila parishodhichu panamadakkoo. Agency-kalkku review ghattathil offer discount kaanaam. Eppol venamenkilum Ad Draft aayi save cheythu pinne thudaraam.",
      hi: "अखबार विज्ञापन बुक करना 📰: 1) Rate Cards देखें, फिर Book खोलें। 2) प्रकाशन, संस्करण और विज्ञापन का प्रकार/साइज़ चुनें। 3) विज्ञापन लिखें, डिज़ाइन अपलोड करें या जनरेट करें। 4) प्रकाशन की तारीखें चुनें। 5) कीमत देखकर भुगतान करें। एजेंसियों को रिव्यू स्टेप पर ऑफ़र डिस्काउंट दिखता है। कभी भी Ad Draft के रूप में सेव करके बाद में पूरा कर सकते हैं।",
      hg: "Newspaper ad book karna 📰: 1) Rate Cards dekhein, phir Book kholein. 2) Publication, edition aur ad type/size chunein. 3) Ad likhein, design upload karein ya generate karein. 4) Release ki dates chunein. 5) Price dekhkar payment karein. Agencies ko review step par offer discount dikhta hai. Kabhi bhi Ad Draft ke roop mein save karke baad mein poora kar sakte hain.",
      ta: "செய்தித்தாள் விளம்பரம் முன்பதிவு 📰: 1) Rate Cards-ஐப் பார்த்து Book-ஐத் திறக்கவும். 2) பத்திரிகை, பதிப்பு, விளம்பர வகை/அளவைத் தேர்ந்தெடுக்கவும். 3) விளம்பரத்தை எழுதவும், வடிவமைப்பைப் பதிவேற்றவும் அல்லது உருவாக்கவும். 4) வெளியீட்டுத் தேதிகளைத் தேர்ந்தெடுக்கவும். 5) விலையைச் சரிபார்த்துப் பணம் செலுத்தவும். முகவர்களுக்கு மதிப்பாய்வு படியில் சலுகைத் தள்ளுபடி தெரியும். எப்போது வேண்டுமானாலும் Ad Draft ஆகச் சேமித்துப் பின்னர் தொடரலாம்.",
    }) },
  { id: "track", keys: ["track", "track booking", "my bookings", "booking status", "status", "receipt", "where is my ad", "order status", "ട്രാക്ക്", "സ്റ്റാറ്റസ്", "ബുക്കിംഗ് സ്റ്റാറ്റസ്", "രസീത്", "track cheyyam", "track engane", "ट्रैक", "स्टेटस", "रसीद", "ட்ராக்", "நிலை", "ரசீது", "track karna"],
    t: () => ({
      en: "Tracking 📦: open Track Booking in the top bar, enter your Booking ID (like INT-2026-123456) and the mobile number or email you gave when booking, then tap Track. You'll see the status (Confirmed or Payment Pending), release date and amount. A booking stays Payment Pending until it is paid from your wallet; you can pay it right there. Approved agencies also see their full booking list on the same page.",
      ml: "ട്രാക്കിംഗ് 📦: ടോപ്പ് ബാറിലെ Track Booking തുറന്ന് നിങ്ങളുടെ Booking ID (ഉദാ: INT-2026-123456) യും ബുക്ക് ചെയ്തപ്പോൾ നൽകിയ മൊബൈൽ നമ്പറോ ഇമെയിലോ നൽകി Track ടാപ്പ് ചെയ്യൂ. സ്റ്റാറ്റസ് (Confirmed അല്ലെങ്കിൽ Payment Pending), റിലീസ് തീയതി, തുക എന്നിവ കാണാം. വാലറ്റിൽ നിന്ന് പണമടയ്ക്കുന്നതുവരെ ബുക്കിംഗ് Payment Pending ആയിരിക്കും, അവിടെത്തന്നെ അടയ്ക്കാം. അംഗീകൃത ഏജൻസികൾക്ക് അതേ പേജിൽ മുഴുവൻ ബുക്കിംഗ് ലിസ്റ്റും കാണാം.",
      mg: "Tracking 📦: top bar-ile Track Booking thurannu ningalude Booking ID (udaa: INT-2026-123456) um book cheytha samayathu koduttha mobile number allenkil email-um koduthu Track tap cheyyoo. Status (Confirmed allenkil Payment Pending), release theeyathi, thuka ennivayum kaanaam. Wallet-il ninnu paisa adakkunnathuvare booking Payment Pending aayirikkum, avide thanne adakkaam. Approved agency-kalkku athe page-il muzhuvan booking list-um kaanaam.",
      hi: "ट्रैकिंग 📦: टॉप बार में Track Booking खोलें, अपनी बुकिंग ID (जैसे INT-2026-123456) और बुकिंग के समय दिया मोबाइल नंबर या ईमेल डालकर Track दबाएँ। स्टेटस (Confirmed या Payment Pending), प्रकाशन की तारीख और राशि दिखेगी। वॉलेट से भुगतान होने तक बुकिंग Payment Pending रहती है, वहीं से भुगतान कर सकते हैं। अप्रूव्ड एजेंसियों को उसी पेज पर अपनी पूरी बुकिंग सूची भी दिखती है।",
      hg: "Tracking 📦: top bar mein Track Booking kholein, apni Booking ID (jaise INT-2026-123456) aur booking ke time diya mobile number ya email daalkar Track dabayein. Status (Confirmed ya Payment Pending), release date aur amount dikhega. Wallet se payment hone tak booking Payment Pending rehti hai, wahin se pay kar sakte hain. Approved agencies ko usi page par apni poori booking list bhi dikhti hai.",
      ta: "கண்காணிப்பு 📦: மேல் பட்டியில் உள்ள Track Booking-ஐத் திறந்து உங்கள் Booking ID (எ.கா. INT-2026-123456) மற்றும் முன்பதிவின்போது கொடுத்த மொபைல் எண் அல்லது மின்னஞ்சலை உள்ளிட்டு Track தட்டுங்கள். நிலை (Confirmed அல்லது Payment Pending), வெளியீட்டுத் தேதி, தொகை தெரியும். வாலெட்டில் இருந்து செலுத்தும் வரை முன்பதிவு Payment Pending ஆக இருக்கும், அங்கேயே செலுத்தலாம். அங்கீகரிக்கப்பட்ட முகவர்களுக்கு அதே பக்கத்தில் முழு முன்பதிவு பட்டியலும் தெரியும்.",
    }) },
  { id: "agency", keys: ["agency", "akshaya", "agent", "partner", "register as agency", "agency offer", "agency discount", "offer", "discount", "commission", "approval", "approved", "ഏജൻസി", "അക്ഷയ", "ഓഫർ", "ഡിസ്കൗണ്ട്", "agency register", "agency offer engane", "एजेंसी", "अक्षय", "ऑफर", "डिस्काउंट", "छूट", "முகவர்", "சலுகை", "தள்ளுபடி"],
    t: () => ({
      en: "Agency / Akshaya accounts 🏢: on the login page, open the Agency / Akshaya tab and register (including your district). An admin reviews the request; until it's approved you can't use agency features. Once approved, your offer percentage (an individual rate if set, otherwise the default) is taken off your newspaper bookings automatically, and you'll see Subtotal, Agency offer and Net payable at review.",
      ml: "ഏജൻസി / അക്ഷയ അക്കൗണ്ടുകൾ 🏢: ലോഗിൻ പേജിൽ Agency / Akshaya ടാബ് തുറന്ന് രജിസ്റ്റർ ചെയ്യൂ (ജില്ലയും നൽകണം). ഒരു അഡ്മിൻ അപേക്ഷ പരിശോധിക്കും; അംഗീകാരം കിട്ടുംവരെ ഏജൻസി സൗകര്യങ്ങൾ ഉപയോഗിക്കാനാവില്ല. അംഗീകരിച്ചാൽ നിങ്ങളുടെ ഓഫർ ശതമാനം (പ്രത്യേക നിരക്ക് ഉണ്ടെങ്കിൽ അത്, ഇല്ലെങ്കിൽ ഡിഫോൾട്ട്) പത്രപ്പരസ്യ ബുക്കിംഗുകളിൽ നിന്ന് സ്വയമേവ കുറയ്ക്കും; റിവ്യൂവിൽ Subtotal, Agency offer, Net payable എന്നിവ കാണാം.",
      mg: "Agency / Akshaya account-ukal 🏢: login page-il Agency / Akshaya tab thurannu register cheyyoo (jillayum nalkanam). Oru admin apeksha parishodhikkum; amgeekaaram kittumvare agency saukaryangal upayogikkaanaavilla. Amgeekarichaal ningalude offer shathamaanam (prathyeka nirakku undenkil athu, illenkil default) newspaper booking-ukalil ninnu thaanaayi kurakkum; review-il Subtotal, Agency offer, Net payable ennivayum kaanaam.",
      hi: "एजेंसी / अक्षय अकाउंट 🏢: लॉगिन पेज पर Agency / Akshaya टैब खोलकर रजिस्टर करें (ज़िला भी दें)। एक एडमिन अनुरोध की समीक्षा करता है; मंज़ूरी मिलने तक एजेंसी सुविधाएँ इस्तेमाल नहीं हो सकतीं। मंज़ूरी के बाद आपका ऑफ़र प्रतिशत (अलग दर हो तो वह, वरना डिफ़ॉल्ट) अखबार बुकिंग से अपने-आप घट जाता है, और रिव्यू पर Subtotal, Agency offer और Net payable दिखते हैं।",
      hg: "Agency / Akshaya account 🏢: login page par Agency / Akshaya tab kholkar register karein (district bhi dein). Ek admin request check karta hai; approval milne tak agency features use nahi ho sakte. Approval ke baad aapka offer percentage (alag rate ho to woh, warna default) newspaper booking se apne-aap ghat jata hai, aur review par Subtotal, Agency offer aur Net payable dikhte hain.",
      ta: "முகவர் / அக்ஷய கணக்குகள் 🏢: உள்நுழைவுப் பக்கத்தில் Agency / Akshaya தாவலைத் திறந்து பதிவு செய்யுங்கள் (மாவட்டத்தையும் கொடுக்கவும்). ஒரு நிர்வாகி கோரிக்கையைச் சரிபார்ப்பார்; ஒப்புதல் கிடைக்கும் வரை முகவர் வசதிகளைப் பயன்படுத்த முடியாது. ஒப்புதலுக்குப் பின் உங்கள் சலுகை சதவீதம் (தனி விகிதம் இருந்தால் அது, இல்லையெனில் இயல்புநிலை) செய்தித்தாள் முன்பதிவுகளில் தானாகக் கழிக்கப்படும்; மதிப்பாய்வில் Subtotal, Agency offer, Net payable தெரியும்.",
    }) },
  { id: "login", keys: ["login", "log in", "sign in", "sign up", "register", "account", "password", "logout", "ലോഗിൻ", "സൈൻ ഇൻ", "അക്കൗണ്ട്", "login engane", "लॉगिन", "साइन इन", "अकाउंट", "உள்நுழை", "கணக்கு"],
    t: () => ({
      en: "Accounts 🔐: use Login in the top bar to sign in or create an account. Agencies and Akshaya centres use the Agency / Akshaya tab. Your wallet, bookings and unlocked templates belong to your account.",
      ml: "അക്കൗണ്ടുകൾ 🔐: ടോപ്പ് ബാറിലെ Login ഉപയോഗിച്ച് സൈൻ ഇൻ ചെയ്യാം അല്ലെങ്കിൽ അക്കൗണ്ട് ഉണ്ടാക്കാം. ഏജൻസികളും അക്ഷയ കേന്ദ്രങ്ങളും Agency / Akshaya ടാബ് ഉപയോഗിക്കണം. വാലറ്റ്, ബുക്കിംഗുകൾ, അൺലോക്ക് ചെയ്ത ടെംപ്ലേറ്റുകൾ എന്നിവ നിങ്ങളുടെ അക്കൗണ്ടിന്റേതാണ്.",
      mg: "Account-ukal 🔐: top bar-ile Login upayogichu sign in cheyyaam allenkil account undaakkaam. Agency-kalum Akshaya kendrangalum Agency / Akshaya tab upayogikkanam. Wallet, booking-ukal, unlock cheytha template-ukal ennivayum ningalude account-inteyaanu.",
    }) },
  { id: "contact", keys: ["contact", "support", "help", "human", "call", "phone", "email", "talk to someone", "whatsapp support", "customer care", "സഹായം", "സപ്പോർട്ട്", "ബന്ധപ്പെ", "sahayam", "support engane", "सहायता", "मदद", "सपोर्ट", "संपर्क", "madad", "sahayata", "உதவி", "ஆதரவு", "தொடர்பு"],
    human: true,
    t: () => ({
      en: `Support 💬: our team is on WhatsApp and phone at ${P1}, or email ${MAIL}. Tap the WhatsApp button below and we'll help with wallet top-ups, templates or bookings.`,
      ml: `സപ്പോർട്ട് 💬: ഞങ്ങളുടെ ടീം WhatsApp-ലും ഫോണിലും ${P1} എന്ന നമ്പറിലും, ഇമെയിൽ ${MAIL}. താഴെയുള്ള WhatsApp ബട്ടൺ ടാപ്പ് ചെയ്താൽ വാലറ്റ് ടോപ്പ്-അപ്പ്, ടെംപ്ലേറ്റ്, ബുക്കിംഗ് എന്നിവയിൽ ഞങ്ങൾ സഹായിക്കും.`,
      mg: `Support 💬: njangalude team WhatsApp-ilum phone-ilum ${P1} number-il, email ${MAIL}. Thazhe-yulla WhatsApp button tap cheythaal wallet top-up, template, booking ennivayil njangal sahayikkum.`,
      hi: `सपोर्ट 💬: हमारी टीम WhatsApp और फोन पर ${P1} पर उपलब्ध है, ईमेल ${MAIL}। नीचे WhatsApp बटन दबाएँ, हम वॉलेट टॉप-अप, टेम्पलेट या बुकिंग में मदद करेंगे।`,
      hg: `Support 💬: hamari team WhatsApp aur phone par ${P1} par available hai, email ${MAIL}. Neeche WhatsApp button dabayein, hum wallet top-up, template ya booking mein madad karenge.`,
      ta: `ஆதரவு 💬: எங்கள் குழு WhatsApp மற்றும் தொலைபேசியில் ${P1} என்ற எண்ணிலும், மின்னஞ்சல் ${MAIL}. கீழே உள்ள WhatsApp பொத்தானைத் தட்டினால் வாலெட் டாப்-அப், டெம்ப்ளேட், முன்பதிவு ஆகியவற்றில் உதவுவோம்.`,
    }) },
  { id: "hi", keys: ["hi", "hello", "hey", "good morning", "good afternoon", "good evening", "who are you", "what can you do", "ഹലോ", "ഹായ്", "നമസ്കാരം", "namaskaram", "suprabhatham", "sughamano", "नमस्ते", "हेलो", "हैलो", "नमस्कार", "namaste", "வணக்கம்", "ஹலோ"],
    t: (c) => {
      const b = c.balancePaise !== null ? rupees(c.balancePaise) : null;
      return {
        en: GUIDE_GREETING(b),
        ml: `ഹായ്, ഞാൻ റോബോ അസിസ്റ്റന്റ് 🤖. വാലറ്റ്, ഇൻവിറ്റേഷൻ & ഗ്രീറ്റിംഗ് സ്റ്റുഡിയോ, പത്രപ്പരസ്യ ബുക്കിംഗ്, ഏജൻസി അക്കൗണ്ടുകൾ എന്നിവയെക്കുറിച്ച് ചോദിക്കൂ.${b ? ` നിങ്ങളുടെ വാലറ്റ് ബാലൻസ് ${b}.` : ""}`,
        mg: `Hi, njan Robo Assistant 🤖. Wallet, Invitation & Greeting Studio, newspaper ad booking, agency account-ukal ennivayekkurichu chodikkoo.${b ? ` Ningalude wallet balance ${b}.` : ""}`,
        hi: `नमस्ते, मैं रोबो असिस्टेंट हूँ 🤖। वॉलेट, इन्विटेशन और ग्रीटिंग स्टूडियो, अखबार विज्ञापन बुकिंग या एजेंसी अकाउंट के बारे में पूछिए।${b ? ` आपका वॉलेट बैलेंस ${b} है।` : ""}`,
        hg: `Namaste, main Robo Assistant hoon 🤖. Wallet, Invitation & Greeting Studio, newspaper ad booking ya agency account ke baare mein poochiye.${b ? ` Aapka wallet balance ${b} hai.` : ""}`,
        ta: `வணக்கம், நான் ரோபோ அசிஸ்டென்ட் 🤖. வாலெட், இன்விடேஷன் & கிரீட்டிங் ஸ்டூடியோ, செய்தித்தாள் விளம்பர முன்பதிவு, முகவர் கணக்குகள் பற்றிக் கேளுங்கள்.${b ? ` உங்கள் வாலெட் இருப்பு ${b}.` : ""}`,
      };
    } },
  { id: "thanks", keys: ["thanks", "thank you", "thx", "great", "perfect", "bye", "goodbye", "നന്ദി", "നന്ദി", "nanni", "धन्यवाद", "शुक्रिया", "shukriya", "dhanyavaad", "நன்றி"],
    t: () => ({
      en: "You're welcome! I'm always one click away if you need anything else. 🤖",
      ml: "സ്വാഗതം! മറ്റെന്തെങ്കിലും വേണമെങ്കിൽ ഞാൻ എപ്പോഴും ഒരു ക്ലിക്ക് അകലെയുണ്ട്. 🤖",
      mg: "Swaagatham! Mattenthenkilum venamenkil njan eppozhum oru click akaleyundu. 🤖",
      hi: "आपका स्वागत है! कुछ और चाहिए तो मैं हमेशा एक क्लिक की दूरी पर हूँ। 🤖",
      hg: "Aapka swagat hai! Kuch aur chahiye to main hamesha ek click door hoon. 🤖",
      ta: "வரவேற்கிறேன்! வேறு ஏதாவது தேவைப்பட்டால் நான் எப்போதும் ஒரு கிளிக் தொலைவில் இருக்கிறேன். 🤖",
    }) },
];

const FALLBACK: Texts = {
  en: "I'm not sure about that one yet. I can help with your wallet and prices, the Invitation & Greeting Studio, newspaper ad booking and tracking, and Agency accounts. Try one of the quick questions, or chat with our team on WhatsApp.",
  ml: "അതിനെക്കുറിച്ച് എനിക്ക് ഇതുവരെ ഉറപ്പില്ല. വാലറ്റും നിരക്കുകളും, ഇൻവിറ്റേഷൻ & ഗ്രീറ്റിംഗ് സ്റ്റുഡിയോ, പത്രപ്പരസ്യ ബുക്കിംഗും ട്രാക്കിംഗും, ഏജൻസി അക്കൗണ്ടുകൾ എന്നിവയിൽ എനിക്ക് സഹായിക്കാം. താഴെയുള്ള ചോദ്യങ്ങളിൽ ഒന്ന് ശ്രമിക്കൂ, അല്ലെങ്കിൽ WhatsApp-ൽ ഞങ്ങളുടെ ടീമുമായി സംസാരിക്കൂ.",
  mg: "Athinekkurichu enikku ithuvare urappilla. Wallet-um nirakkukalum, Invitation & Greeting Studio, newspaper ad booking-um tracking-um, agency account-ukal ennivayil enikku sahayikkaam. Thazheyulla chodyangalil onnu shramikkoo, allenkil WhatsApp-il njangalude team-umaayi samsaarikkoo.",
  hi: "इस बारे में मुझे अभी पक्का पता नहीं है। मैं वॉलेट और कीमतों, इन्विटेशन और ग्रीटिंग स्टूडियो, अखबार विज्ञापन बुकिंग और ट्रैकिंग, और एजेंसी अकाउंट में मदद कर सकता हूँ। नीचे दिए सवालों में से कोई आज़माएँ, या WhatsApp पर हमारी टीम से बात करें।",
  hg: "Is baare mein mujhe abhi pakka pata nahi hai. Main wallet aur prices, Invitation & Greeting Studio, newspaper ad booking aur tracking, aur agency account mein madad kar sakta hoon. Neeche diye sawaalon mein se koi try karein, ya WhatsApp par hamari team se baat karein.",
  ta: "இதைப் பற்றி எனக்கு இன்னும் உறுதியாகத் தெரியவில்லை. வாலெட் மற்றும் விலைகள், இன்விடேஷன் & கிரீட்டிங் ஸ்டூடியோ, செய்தித்தாள் விளம்பர முன்பதிவு மற்றும் கண்காணிப்பு, முகவர் கணக்குகள் ஆகியவற்றில் உதவ முடியும். கீழே உள்ள கேள்விகளில் ஒன்றை முயலுங்கள், அல்லது WhatsApp-ல் எங்கள் குழுவுடன் பேசுங்கள்.",
};

/** Appended to every "needs a human" reply, in the user's own language and script, with the live support number. */
const HUMAN_LINE: Record<Lang, (p: string) => string> = {
  en: (p) => `This needs our support team. WhatsApp us on ${p} and we'll help you personally.`,
  ml: (p) => `ഇതിന് ഞങ്ങളുടെ സപ്പോർട്ട് ടീമിന്റെ സഹായം വേണം. ${p} എന്ന നമ്പറിൽ WhatsApp ചെയ്യൂ.`,
  mg: (p) => `Ithinu njangalude support team-inte sahayam venam. ${p} number-il WhatsApp cheyyoo.`,
  hi: (p) => `इसके लिए हमारी सपोर्ट टीम की मदद चाहिए। ${p} पर WhatsApp करें।`,
  hg: (p) => `Iske liye hamari support team ki madad chahiye. ${p} par WhatsApp karein.`,
  ta: (p) => `இதற்கு எங்கள் ஆதரவுக் குழுவின் உதவி தேவை. ${p} எண்ணில் WhatsApp செய்யுங்கள்.`,
};
const withPhone = (t: string, c: GuideCtx, lang: Lang, human: boolean) => {
  const phone = c.snap?.contact.phone ?? P1, base = t.split(P1).join(phone);
  return human && !base.includes(phone) ? `${base}\n\n${(HUMAN_LINE[lang] ?? HUMAN_LINE.en)(phone)}` : base;
};

export interface GuideResult { text: string; human: boolean; id: string; lang: Lang; /** A strong keyword hit that has a reply written in the user's own language: safe to show instantly, no model call needed. */ confident: boolean; /** The reply is in the user's language (false only when we had to fall back to a localised "ask differently" note). */ localized: boolean }

/** Best-scoring answer in the user's language and script. Longer keyword matches count more, so specific questions beat generic ones. */
export function guideAnswer(q: string, c: GuideCtx, forced?: Lang): GuideResult {
  const lang = forced ?? detectLang(q);
  const norm = q.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim(), padded = ` ${norm} `;
  let best: { g: G; score: number } | null = null;
  for (const g of KB) {
    let score = 0;
    for (const k of g.keys) {
      const kk = k.toLowerCase();
      const nonLatin = /[^\u0000-ɏ]/.test(kk);
      const hit = nonLatin || kk.includes(" ") ? norm.includes(kk) : padded.includes(` ${kk} `) || (kk.length > 4 && norm.includes(kk));
      if (hit) score += kk.length >= 8 ? 3 : kk.length >= 5 || nonLatin ? 2 : 1;
    }
    if (score > 0 && (!best || score > best.score)) best = { g, score };
  }
  if (best) {
    const t = best.g.t(c), own = t[lang];
    if (own) return { text: withPhone((own + liveExtra(best.g.id, c, lang)).split(RATE_TOKEN).join(NO_RATE[lang]), c, lang, !!best.g.human), human: !!best.g.human, id: best.g.id, lang, confident: best.score >= 2 || best.g.id === "balance", localized: true };
    return { text: withPhone(FALLBACK[lang] ?? FALLBACK.en, c, lang, true), human: true, id: `${best.g.id}-unlocalized`, lang, confident: false, localized: false };
  }
  return { text: withPhone(FALLBACK[lang] ?? FALLBACK.en, c, lang, true), human: true, id: "fallback", lang, confident: false, localized: lang === "en" || lang in FALLBACK };
}
