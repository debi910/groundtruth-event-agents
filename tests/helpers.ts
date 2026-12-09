import { buildGrounding } from "../src/lib/grounding";
import type { EventInput } from "../src/lib/schema";
import type { RainRisk } from "../src/lib/weather";

export const TODAY = "2026-12-09";
export const baseInput = (o: Partial<EventInput> = {}): EventInput => ({
  eventType: "birthday", date: "2027-02-10", budget: 100000, guests: 40, city: "pune", venue: "indoor", food: "veg", notes: "", ...o,
});
export const noRain: RainRisk = { status: "ok", probability: 0.05, rainyDays: 3, sampleDays: 70, years: "2016–2025" };
export const heavyRain: RainRisk = { status: "ok", probability: 0.8, rainyDays: 56, sampleDays: 70, years: "2016–2025" };
export const g = (input: EventInput, rain: RainRisk = noRain) => buildGrounding(input, TODAY, rain);
