import { NextResponse } from "next/server";
import { PROMPT_VERSION } from "../../../lib/prompts";

export const runtime = "nodejs";
export function GET() {
  return NextResponse.json({
    ok: true,
    promptVersion: PROMPT_VERSION,
    providers: { gemini: Boolean(process.env.GEMINI_API_KEY), groq: Boolean(process.env.GROQ_API_KEY) },
  });
}
