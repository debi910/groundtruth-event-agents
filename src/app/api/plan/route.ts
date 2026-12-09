import { NextResponse } from "next/server";
import { z } from "zod";
import { RateLimiter } from "../../../lib/guard";
import { modelFromEnv } from "../../../lib/llm";
import { EventInputSchema } from "../../../lib/schema";
import { planEvent } from "../../../lib/service";

export const runtime = "nodejs";
export const maxDuration = 60;

const limiter = new RateLimiter(Number(process.env.RATE_LIMIT_PER_MIN || 8), 60_000);
const BodySchema = z.object({ input: EventInputSchema, mode: z.enum(["trio", "single", "plain"]).default("trio") }).strict();

export async function POST(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = limiter.check(ip);
  if (!rl.ok) return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });

  // Same-origin only: blocks other sites from spending our model quota from a user's browser.
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) return NextResponse.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });

  const len = Number(req.headers.get("content-length") || 0);
  if (len > 4_000) return NextResponse.json({ error: "Request too large." }, { status: 413 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success)
    return NextResponse.json({ error: "Invalid input.", details: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });

  try {
    const out = await planEvent(parsed.data.input, parsed.data.mode, { model: modelFromEnv() });
    return NextResponse.json(out);
  } catch (e) {
    console.error("plan failed", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Planning failed. Please try again." }, { status: 502 });
  }
}
