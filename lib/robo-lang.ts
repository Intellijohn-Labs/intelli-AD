/**
 * Language and script detection for Robo Assistant (shared by the chat UI and /api/assistant). No network, no dependencies.
 * Script wins: Malayalam / Devanagari / Tamil characters decide the language outright. For Latin text, common romanised Malayalam
 * ("Manglish") and romanised Hindi ("Hinglish") words decide; otherwise it is English.
 */
export type Lang = "en" | "ml" | "mg" | "hi" | "hg" | "ta";

export const LANG_NAME: Record<Lang, string> = { en: "English", ml: "Malayalam (മലയാളം script)", mg: "Manglish (Malayalam written in English letters)", hi: "Hindi (Devanagari script)", hg: "Hinglish (Hindi written in English letters)", ta: "Tamil (Tamil script)" };

const MANGLISH = new Set(["engane", "enganeya", "enganeyanu", "ethra", "ethraya", "cheyyam", "cheyyan", "cheyyuka", "cheyyaam", "cheyyaan", "cheyth", "cheythal", "cheythu", "walet", "waletil", "walletil", "kittum", "kittiyilla", "kittunnilla", "enthanu", "enthaanu", "entha", "enthu", "enthokke", "venam", "venda", "vendaa", "aanu", "aano", "illa", "ayakkam", "ayakkan", "ayakkaam", "ayakkaan", "roopa", "evide", "evideya", "ente", "njan", "ningal", "ningalude", "sahayam", "kanikkam", "kaanam", "undo", "ondo", "aayi", "nokku", "nokkam", "samayam", "chodikkam", "parayu", "parayoo", "tharam", "tharumo", "varunnilla", "pattumo", "pattum", "athu", "ithu", "ippo", "ippol", "oru", "onnu", "ellam", "kooduthal", "kurachu", "cash", "adikkam", "idanam", "idam", "thurakkam", "thurakkan", "cheyyendath", "ariyanam", "ariyillaa", "nanni", "namaskaram", "sughamano", "sukhamano", "adipoli", "chetta", "chechi"]);
// "cash", "oru" are weak on their own: they only count with another Manglish word (see below).
const WEAK_M = new Set(["cash", "oru", "onnu", "athu", "ithu", "ellam"]);
const HINGLISH = new Set(["kaise", "kya", "hai", "hain", "kitna", "kitne", "karna", "karni", "karein", "kare", "kar", "mein", "me", "nahi", "nahin", "chahiye", "batao", "bataiye", "mera", "meri", "mujhe", "aap", "aapka", "aapke", "hum", "kaun", "kahan", "kyun", "kab", "paise", "kharch", "bhejna", "bhejo", "dalna", "daalna", "jodna", "sakta", "sakte", "sakti", "milega", "milta", "hota", "hoga", "wala", "wali", "abhi", "dikhao", "shukriya", "dhanyavaad", "namaste", "theek", "accha", "acha", "kaam", "madad", "sahayata"]);
const WEAK_H = new Set(["me", "kar", "hum", "hai"]);

const count = (re: RegExp, s: string) => (s.match(re) ?? []).length;

export function detectLang(text: string): Lang {
  const ml = count(/[ഀ-ൿ]/g, text), hi = count(/[ऀ-ॿ]/g, text), ta = count(/[஀-௿]/g, text);
  if (ml + hi + ta > 0) return ml >= hi && ml >= ta ? "ml" : hi >= ta ? "hi" : "ta";
  const words = text.toLowerCase().replace(/[^a-z\s'-]/g, " ").split(/\s+/).filter(Boolean);
  let m = 0, h = 0, mStrong = 0, hStrong = 0;
  for (const w of words) {
    if (MANGLISH.has(w)) { m++; if (!WEAK_M.has(w)) mStrong++; }
    if (HINGLISH.has(w)) { h++; if (!WEAK_H.has(w)) hStrong++; }
  }
  if (mStrong === 0 && hStrong === 0) return "en";
  return hStrong > mStrong || (hStrong === mStrong && h > m) ? "hg" : "mg";
}
