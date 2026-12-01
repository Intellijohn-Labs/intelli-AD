import "server-only";
import type { AiConfig } from "@/lib/ai-config";

/** Plain-text completion through the provider configured in Admin → AI settings (Gemini or Claude). Throws with a short message on failure. */
export async function generateText(cfg: AiConfig, keys: { gemini: string | null; claude: string | null }, system: string, user: string, maxTokens = 500): Promise<string> {
  if (cfg.provider === "claude") {
    if (!keys.claude) throw new Error("not configured");
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { "Content-Type": "application/json", "x-api-key": keys.claude, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, temperature: 0.3, system, messages: [{ role: "user", content: user }] }), signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Claude ${res.status}`);
    const j = await res.json();
    return (j?.content ?? []).map((b: { text?: string }) => b.text ?? "").join("").trim();
  }
  if (!keys.gemini) throw new Error("not configured");
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": keys.gemini },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: user }] }], generationConfig: { temperature: 0.3, maxOutputTokens: maxTokens } }), signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const j = await res.json();
  return (j?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
}
