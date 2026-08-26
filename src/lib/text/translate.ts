/**
 * Meaning translation for captions, titles, and hashtag names.
 * Usernames, URLs, ids, sponsored, media_type, and display Names are out of scope.
 */
import { getOpenAiApiKey, getOllamaApiKey } from "../settings/credentials";
import { getStorage } from "../storage";
import { needsTranslation } from "./script";

export const TRANSLATED_LANG = "en";

export type TranslateFn = (text: string) => Promise<string | null>;

type ChatTranslatorConfig = {
  endpoint: string;
  apiKey: string | null;
  model: string;
  timeoutMs: number;
};

function chatCompletionsUrl(baseUrl: string): string {
  const normalized = baseUrl.replace(/\/+$/, "");
  if (normalized.endsWith("/chat/completions")) return normalized;
  if (normalized.endsWith("/v1")) return `${normalized}/chat/completions`;
  return `${normalized}/v1/chat/completions`;
}

export async function resolveChatTranslatorConfig(): Promise<ChatTranslatorConfig | null> {
  const modelOverride = process.env.INSTAGRAM_SAVES_TRANSLATE_MODEL?.trim();
  const storage = await getStorage();
  const settings = await storage.settings.getRuntimeAppSettings();
  const openaiKey = getOpenAiApiKey();
  if (openaiKey) {
    return {
      endpoint: chatCompletionsUrl(settings.openai.baseUrl),
      apiKey: openaiKey,
      model: modelOverride || "gpt-4o-mini",
      timeoutMs: settings.timeoutMs,
    };
  }
  if (modelOverride && (settings.ollama.enabled.saves || settings.ollama.enabled.likes)) {
    return {
      endpoint: chatCompletionsUrl(settings.ollama.baseUrl),
      apiKey: getOllamaApiKey(),
      model: modelOverride,
      timeoutMs: settings.timeoutMs,
    };
  }
  return null;
}

function parseTranslatedContent(content: string, original: string): string | null {
  const trimmed = content.trim();
  if (!trimmed) return null;
  const unquoted = trimmed.replace(/^["']|["']$/g, "").trim();
  if (!unquoted) return null;
  if (unquoted.localeCompare(original.trim(), undefined, { sensitivity: "accent" }) === 0) {
    return null;
  }
  return unquoted;
}

async function chatTranslate(
  config: ChatTranslatorConfig,
  text: string,
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs);
  try {
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`;
    const response = await fetch(config.endpoint, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        messages: [
          {
            role: "system",
            content:
              "Translate the user's text into English. Return only the translation. Do not translate @usernames, URLs, or ids. Keep hashtag meaning, not the # sigil. If the text is already English, repeat it unchanged.",
          },
          { role: "user", content: text },
        ],
      }),
    });
    if (!response.ok) {
      throw new Error(`Translator HTTP ${response.status}`);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string") return null;
    return parseTranslatedContent(content, text);
  } finally {
    clearTimeout(timer);
  }
}

export async function createTranslator(): Promise<TranslateFn | null> {
  const config = await resolveChatTranslatorConfig();
  if (!config) return null;
  return (text) => chatTranslate(config, text);
}

export async function translateIfNeeded(
  text: string | null | undefined,
  translate: TranslateFn,
): Promise<string | null> {
  const trimmed = text?.trim();
  if (!trimmed || !needsTranslation(trimmed)) return null;
  return translate(trimmed);
}
