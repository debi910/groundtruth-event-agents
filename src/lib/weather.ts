import { addDays, daysBetween } from "./dates";

/**
 * Rain risk for a city and calendar date from REAL observations:
 * Open-Meteo Historical Weather API (ERA5 reanalysis), free, no key. https://open-meteo.com/en/docs/historical-weather-api
 * Method: for each of the last 10 years, look at the event's day-of-year ±3 days and count
 * "rainy days" using IMD's definition (daily rainfall >= 2.5 mm). Probability = rainy / total.
 * If the event is <= 14 days away we also read the live forecast probability.
 * Failure => status "unavailable". We never invent a number.
 */
export const RAIN_SOURCE = {
  label: "Open-Meteo historical archive (ERA5), 10 years, ±3 days; rainy day = ≥2.5 mm (IMD definition)",
  url: "https://open-meteo.com/en/docs/historical-weather-api",
};

export type RainRisk =
  | { status: "ok"; probability: number; rainyDays: number; sampleDays: number; years: string; forecastProbability?: number; nearby?: { date: string; probability: number }[] }
  | { status: "unavailable"; reason: string };

export interface DailySeries {
  time: string[];
  precipitation_sum: (number | null)[];
}

/** Pure: compute rainy-day probability for month-day window from a daily series. */
export function rainProbabilityFromSeries(series: DailySeries, eventDate: string, windowDays = 3, thresholdMm = 2.5) {
  const md = eventDate.slice(5);
  let rainy = 0;
  let total = 0;
  const years = new Set<string>();
  series.time.forEach((t, i) => {
    const y = t.slice(0, 4);
    const anchor = `${y}-${md === "02-29" ? "02-28" : md}`;
    const d = Math.abs(daysBetween(anchor, t));
    if (d <= windowDays) {
      const v = series.precipitation_sum[i];
      if (v === null || v === undefined) return;
      total++;
      years.add(y);
      if (v >= thresholdMm) rainy++;
    }
  });
  return { rainy, total, probability: total ? rainy / total : NaN, years: [...years].sort() };
}

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export async function getRainRisk(
  lat: number,
  lon: number,
  eventDate: string,
  today: string,
  fetcher: Fetcher = fetch,
): Promise<RainRisk> {
  const endYear = Number(today.slice(0, 4)) - 1;
  const start = `${endYear - 9}-01-01`;
  const end = `${endYear}-12-31`;
  const url =
    `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}` +
    `&start_date=${start}&end_date=${end}&daily=precipitation_sum&timezone=Asia%2FKolkata`;
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { status: "unavailable", reason: `archive HTTP ${res.status}` };
    const json = (await res.json()) as { daily?: DailySeries };
    if (!json.daily?.time?.length) return { status: "unavailable", reason: "archive returned no data" };
    const r = rainProbabilityFromSeries(json.daily, eventDate);
    if (!r.total) return { status: "unavailable", reason: "no observations for that date window" };
    const out: RainRisk = {
      status: "ok",
      probability: Math.round(r.probability * 100) / 100,
      rainyDays: r.rainy,
      sampleDays: r.total,
      years: `${r.years[0]}–${r.years[r.years.length - 1]}`,
    };
    // What-if: the same 10-year statistic for every date within ±14 days of the event.
    out.nearby = [];
    for (let d = -14; d <= 14; d++) {
      const date = addDays(eventDate, d);
      const n = rainProbabilityFromSeries(json.daily, date);
      if (n.total) out.nearby.push({ date, probability: Math.round(n.probability * 100) / 100 });
    }
    const forecast = await getForecast(lat, lon, eventDate, today, fetcher);
    if (forecast !== undefined) out.forecastProbability = forecast;
    return out;
  } catch (e) {
    return { status: "unavailable", reason: e instanceof Error ? e.message : "network error" };
  }
}

/** Live forecast probability (0-1) when the event is within 14 days; undefined otherwise or on failure. */
async function getForecast(lat: number, lon: number, eventDate: string, today: string, fetcher: Fetcher): Promise<number | undefined> {
  const ahead = daysBetween(today, eventDate);
  if (ahead < 0 || ahead > 14) return undefined;
  try {
    const f = await fetcher(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=precipitation_probability_max&timezone=Asia%2FKolkata&start_date=${eventDate}&end_date=${eventDate}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!f.ok) return undefined;
    const fj = (await f.json()) as { daily?: { precipitation_probability_max?: (number | null)[] } };
    const p = fj.daily?.precipitation_probability_max?.[0];
    return typeof p === "number" ? p / 100 : undefined;
  } catch {
    return undefined;
  }
}
