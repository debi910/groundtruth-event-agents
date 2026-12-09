import { runSingle, runTrio, type PlanResult } from "./agents";
import { fallbackPlan } from "./fallback";
import { getCity } from "./data/cities";
import { todayIST } from "./dates";
import { buildGrounding, type Grounding } from "./grounding";
import { LRU } from "./guard";
import type { Model } from "./llm";
import type { EventInput } from "./schema";
import { getRainRisk, type RainRisk } from "./weather";

const rainCache = new LRU<RainRisk>(200);
const planCache = new LRU<{ grounding: Grounding; result: PlanResult }>(100);

export interface PlanDeps {
  model: Model | null;
  fetcher?: typeof fetch;
  today?: string;
}

export async function planEvent(input: EventInput, mode: "trio" | "single" | "plain", deps: PlanDeps) {
  const today = deps.today ?? todayIST();
  const key = JSON.stringify([mode, today, input]);
  const hit = planCache.get(key);
  if (hit) return { ...hit, cached: true };

  const city = getCity(input.city)!;
  const rainKey = `${input.city}:${input.date.slice(5)}:${today.slice(0, 4)}`;
  let rain = rainCache.get(rainKey);
  if (!rain) {
    rain = await getRainRisk(city.lat, city.lon, input.date, today, deps.fetcher ?? fetch);
    if (rain.status === "ok") rainCache.set(rainKey, rain);
  }
  const grounding = buildGrounding(input, today, rain);

  let result: PlanResult;
  if (!deps.model) result = fallbackPlan(input, grounding, "no API key configured");
  else {
    try {
      result = mode === "trio" ? await runTrio(input, grounding, deps.model) : await runSingle(input, grounding, deps.model, mode === "single");
    } catch (e) {
      if (mode !== "trio") throw e;
      result = fallbackPlan(input, grounding, e instanceof Error ? e.message.slice(0, 120) : "model error");
    }
  }
  if (result.provider !== "rule-based-backup") planCache.set(key, { grounding, result });
  return { grounding, result, cached: false };
}
