import { GoogleGenAI } from "@google/genai";

/** A model is just "system + user -> JSON text". Injected, so tests use a fake. */
export type Model = (system: string, user: string) => Promise<{ text: string; provider: string }>;

export class ModelUnavailableError extends Error {}

/** Gemini (Google AI Studio) via the official @google/genai SDK. Server-side only. */
/**
 * Default models per https://ai.google.dev/gemini-api/docs/deprecations (checked 2026-12-09):
 * 2.5 models are limited to past users, so new keys use the Gemini 3.x family.
 * Flash-Lite first (fast, highest free quota), then Flash.
 */
export const DEFAULT_GEMINI_MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];

export function geminiModel(apiKey: string, model = DEFAULT_GEMINI_MODELS[0]!): Model {
  const ai = new GoogleGenAI({ apiKey });
  return async (system, user) => {
    const res = await ai.models.generateContent({
      model,
      contents: user,
      config: { systemInstruction: system, responseMimeType: "application/json", temperature: 0.4, maxOutputTokens: 4096 },
    });
    const text = res.text;
    if (!text) throw new Error("Gemini returned no text");
    return { text, provider: `gemini:${model}` };
  };
}

/** Groq (OpenAI-compatible) as a free fallback when Gemini is rate-limited. */
export function groqModel(apiKey: string, model = process.env.GROQ_MODEL || "llama-3.3-70b-versatile"): Model {
  return async (system, user) => {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) throw new Error(`Groq HTTP ${res.status}`);
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = j.choices?.[0]?.message?.content;
    if (!text) throw new Error("Groq returned no text");
    return { text, provider: `groq:${model}` };
  };
}

/** Try each model in order; the first success wins. */
export function withFallback(models: Model[]): Model {
  return async (system, user) => {
    const errors: string[] = [];
    for (const m of models) {
      try {
        return await m(system, user);
      } catch (e) {
        errors.push(e instanceof Error ? e.message : String(e));
      }
    }
    throw new ModelUnavailableError(errors.join(" | ") || "no model configured");
  };
}

export function modelFromEnv(env: Record<string, string | undefined> = process.env): Model | null {
  const models: Model[] = [];
  if (env.GEMINI_API_KEY) {
    const ids = env.GEMINI_MODEL ? [env.GEMINI_MODEL, ...DEFAULT_GEMINI_MODELS.filter((m) => m !== env.GEMINI_MODEL)] : DEFAULT_GEMINI_MODELS;
    for (const id of ids) models.push(geminiModel(env.GEMINI_API_KEY, id));
  }
  if (env.GROQ_API_KEY) models.push(groqModel(env.GROQ_API_KEY));
  return models.length ? withFallback(models) : null;
}

/** Pull the first JSON object out of a model reply (handles ```json fences). */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = (fenced?.[1] ?? text).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in model output");
  return JSON.parse(body.slice(start, end + 1));
}
