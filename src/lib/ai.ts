import { GoogleGenAI } from "@google/genai";
import { log } from "@/lib/observability/log";

export interface AiProductSuggestion {
  name: string;
  description: string;
  tags: string[];
  category: string;
  suggestedPrice: number | null;
}
type GenerateContentRequest = Parameters<
  GoogleGenAI["models"]["generateContent"]
>[0];

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function getErrorStatus(error: unknown): unknown {
  if (!isRecord(error)) {
    return undefined;
  }

  const nestedError = isRecord(error.error)
    ? error.error
    : undefined;

  return error.status ?? nestedError?.code;
}
/**
 * Models tried in order for each attempt. Retries across attempts (with
 * backoff) are owned by the BullMQ ai queue, not by this module.
 */
const MODELS = ["gemini-flash-lite-latest", "gemini-3.7-flash"] as const;

const SYSTEM_PROMPT = `You are a product cataloging assistant for an e-commerce store.

You will be shown a photo of a single product.

Respond with ONLY a JSON object (no markdown fences, no commentary) matching this exact shape:

{
  "name": string,
  "description": string,
  "tags": string[],
  "category": string,
  "suggestedPrice": number | null
}

Rules:
- name: short, sellable product title, max 70 characters
- description: 2-4 sentences, persuasive but accurate
- tags: 4-8 lowercase search tags
- category: best single category, for example "Electronics", "Clothing", "Home & Kitchen", "Beauty", "Toys", "Sports"
- suggestedPrice: reasonable USD price guess if identifiable, otherwise null
- Only describe what is visibly present in the image.
- Do not invent brand names that cannot be seen.
- Do not invent specifications that cannot be determined from the image.
- If something cannot be determined, omit it or use null.`;

export class AiNotConfiguredError extends Error {
  constructor() {
    super("GEMINI_API_KEY is not set");
    this.name = "AiNotConfiguredError";
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY ?? process.env.Gemini_API_KEY;
  if (!apiKey) throw new AiNotConfiguredError();
  return new GoogleGenAI({ apiKey });
}

function mimeFromDataUrl(dataUrl: string): string {
  const match = dataUrl.match(/^data:([^;]+);base64,/);

  return match?.[1] ?? "image/jpeg";
}

function base64FromDataUrl(dataUrl: string): string {
  const marker = "base64,";
  const index = dataUrl.indexOf(marker);

  if (index === -1) {
    return dataUrl;
  }

  return dataUrl.slice(index + marker.length);
}


export type AiErrorKind = "not_configured" | "rate_limited" | "transient" | "invalid_response" | "permanent";

const TRANSIENT_STATUSES = new Set([500, 502, 503, 504]);

export function classifyAiError(error: unknown): AiErrorKind {
  if (error instanceof AiNotConfiguredError) return "not_configured";
  if (error instanceof SyntaxError) return "invalid_response";
  const status = getErrorStatus(error);
  if (status === 429) return "rate_limited";
  if (typeof status === "number" && TRANSIENT_STATUSES.has(status)) return "transient";
  // No HTTP status usually means a network failure: worth retrying.
  if (status === undefined) return "transient";
  return "permanent";
}

async function generateWithFallback(
  client: GoogleGenAI,
  contents: GenerateContentRequest["contents"],
  config: GenerateContentRequest["config"]
) {
  let lastError: unknown;

  for (const model of MODELS) {
    try {
      return await client.models.generateContent({ model, contents, config });
    } catch (error: unknown) {
      lastError = error;
      const kind = classifyAiError(error);
      log.warn("gemini model failed", { model, kind, status: String(getErrorStatus(error)) });
      // Only overload-type failures are worth trying another model for.
      if (kind !== "rate_limited" && kind !== "transient") throw error;
    }
  }

  throw lastError ?? new Error("All Gemini models failed.");
}

export async function generateProductFromImage(
  imageDataUrl: string
): Promise<AiProductSuggestion> {
  const client = getClient();

  const mediaType = mimeFromDataUrl(
    imageDataUrl
  );

  const base64 = base64FromDataUrl(
    imageDataUrl
  );

  const response = await generateWithFallback(
      client,
      [
        {
          inlineData: {
            mimeType: mediaType,
            data: base64,
          },
        },
        {
          text: `${SYSTEM_PROMPT}

Analyze this product photo and return the JSON object exactly as instructed.`,
        },
      ],
      {
        responseMimeType: "application/json",
      }
    );

    const text = response.text;

    if (!text) {
      // SyntaxError => classified as invalid_response (not retried forever).
      throw new SyntaxError("AI response did not contain text content.");
    }

    const jsonText = extractJson(text);

    const parsed: unknown = JSON.parse(jsonText);

    return normalizeSuggestion(parsed);
}

function extractJson(text: string): string {
  const trimmed = text.trim();

  const fenceMatch = trimmed.match(
    /```(?:json)?\s*([\s\S]*?)\s*```/
  );

  if (fenceMatch) {
    return fenceMatch[1];
  }

  const firstBrace =
    trimmed.indexOf("{");

  const lastBrace =
    trimmed.lastIndexOf("}");

  if (
    firstBrace !== -1 &&
    lastBrace !== -1
  ) {
    return trimmed.slice(
      firstBrace,
      lastBrace + 1
    );
  }

  return trimmed;
}

function normalizeSuggestion(
  parsed: unknown
): AiProductSuggestion {
  const data = isRecord(parsed) ? parsed : {};

  return {
    name:
      String(data.name ?? "").slice(0, 120) ||
      "Untitled Product",

    description: String(
      data.description ?? ""
    ).slice(0, 2000),

    tags: Array.isArray(data.tags)
      ? data.tags
          .map((tag: unknown) =>
            String(tag).toLowerCase().trim()
          )
          .filter(Boolean)
          .slice(0, 10)
      : [],

    category: String(
      data.category ?? "Uncategorized"
    ),

    suggestedPrice:
      typeof data.suggestedPrice === "number" &&
      Number.isFinite(data.suggestedPrice)
        ? Math.max(
            0,
            Math.round(data.suggestedPrice * 100) / 100
          )
        : null,
  };
}
