import { COST_SOURCE, getCity, medianPerPlate } from "./data/cities";
import { findHolidayClashes, HOLIDAY_SOURCE, type HolidayResult } from "./data/holidays";
import { daysBetween } from "./dates";
import { examClashes, EXAM_SOURCE } from "./data/exams";
import type { EventInput } from "./schema";
import { RAIN_SOURCE, type RainRisk } from "./weather";

export interface DateOption {
  date: string;
  rain: number | null;
  holiday: string | null;
  exams: string[];
  risk: number; // lower is better; computed in code
}

/**
 * What-if date finder (pure code, no AI): score every date within ±14 days on the same
 * real data (rain only counts for outdoor venues; holiday +0.3; exam window +0.2) and
 * return the 3 lowest-risk dates that are still in the future and different from the chosen one.
 */
export function dateAlternatives(input: EventInput, today: string, rain: RainRisk): DateOption[] {
  const nearby = rain.status === "ok" && rain.nearby?.length ? rain.nearby : null;
  const candidates = nearby ? nearby.map((n) => ({ date: n.date, p: n.probability as number | null })) : [];
  return candidates
    .filter((c) => c.date !== input.date && daysBetween(today, c.date) > 0)
    .map((c) => {
      const h = findHolidayClashes(c.date, 0);
      const holiday = h.covered && h.clashes[0] ? h.clashes[0].holiday.name : null;
      const exams = examClashes(c.date);
      const rainPart = input.venue === "outdoor" && c.p !== null ? c.p : 0;
      return { date: c.date, rain: c.p, holiday, exams, risk: Math.round((rainPart + (holiday ? 0.3 : 0) + (exams.length ? 0.2 : 0)) * 100) / 100 };
    })
    .sort((a, b) => a.risk - b.risk || Math.abs(daysBetween(input.date, a.date)) - Math.abs(daysBetween(input.date, b.date)))
    .slice(0, 3);
}

/** Real-world facts the agents must respect. Computed by code, cited, never invented. */
export interface Grounding {
  today: string;
  daysUntil: number;
  cityName: string;
  medianPerPlate: number;
  foodPerGuestCeiling: number; // whole budget / guests
  holidays: HolidayResult;
  rain: RainRisk;
  exams: string[];
  alternatives: DateOption[];
  sources: { label: string; url: string }[];
}

export function buildGrounding(input: EventInput, today: string, rain: RainRisk): Grounding {
  const city = getCity(input.city);
  if (!city) throw new Error("unknown city");
  return {
    today,
    daysUntil: daysBetween(today, input.date),
    cityName: city.name,
    medianPerPlate: medianPerPlate(city, input.food),
    foodPerGuestCeiling: Math.floor(input.budget / input.guests),
    holidays: findHolidayClashes(input.date, 1),
    rain,
    exams: examClashes(input.date),
    alternatives: dateAlternatives(input, today, rain),
    sources: [
      { label: COST_SOURCE.label, url: COST_SOURCE.url },
      { label: HOLIDAY_SOURCE.label, url: HOLIDAY_SOURCE.url },
      { label: RAIN_SOURCE.label, url: RAIN_SOURCE.url },
      { label: EXAM_SOURCE.label, url: EXAM_SOURCE.url },
    ],
  };
}

/** Compact fact sheet injected into every agent prompt. */
export function groundingFacts(g: Grounding, input: EventInput): string {
  const lines = [
    `Today (IST): ${g.today}. Days until event: ${g.daysUntil}.`,
    `City: ${g.cityName}. Median ${input.food === "veg" ? "veg" : "non-veg"} price per plate there: ₹${g.medianPerPlate} (VenueLook Dec 2026).`,
    `Whole budget per guest: ₹${g.foodPerGuestCeiling}.`,
  ];
  if (!g.holidays.covered) lines.push("Holiday data: not covered for this year.");
  else if (g.holidays.clashes.length)
    lines.push(
      "Holiday clash: " +
        g.holidays.clashes.map((c) => `${c.holiday.name} (${c.holiday.date}, ${c.daysApart === 0 ? "same day" : `${c.daysApart > 0 ? "+" : ""}${c.daysApart} day`})`).join("; "),
    );
  else lines.push("No gazetted holiday within ±1 day.");
  if (g.rain.status === "ok")
    lines.push(
      `Historical rain chance on this date: ${Math.round(g.rain.probability * 100)}% (${g.rain.rainyDays}/${g.rain.sampleDays} days, ${g.rain.years}).` +
        (g.rain.forecastProbability !== undefined ? ` Live forecast: ${Math.round(g.rain.forecastProbability * 100)}%.` : ""),
    );
  else lines.push("Rain data: unavailable.");
  lines.push(g.exams.length ? `Exam clash: date falls in ${g.exams.join(" and ")} (students and families busy).` : "No CBSE board exam clash.");
  lines.push(`Venue: ${input.venue}.`);
  return lines.join("\n");
}
