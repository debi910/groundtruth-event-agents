import { describe, expect, it } from "vitest";
import { getRainRisk, rainProbabilityFromSeries } from "../src/lib/weather";

const series = {
  time: ["2024-07-08", "2024-07-10", "2024-07-20", "2025-07-09", "2025-07-11", "2025-01-01"],
  precipitation_sum: [10, 0, 50, 3, null, 30],
};

describe("rain climatology", () => {
  it("counts rainy days (>=2.5mm) within ±3 days across years", () => {
    const r = rainProbabilityFromSeries(series, "2027-07-10");
    expect(r.total).toBe(3); // 07-08, 07-10 (2024), 07-09 (2025); null skipped; 07-20 and 01-01 outside
    expect(r.rainy).toBe(2);
    expect(r.years).toEqual(["2024", "2025"]);
  });
  it("calls Open-Meteo and returns a probability", async () => {
    const fake = async (url: string) => {
      expect(url).toContain("archive-api.open-meteo.com");
      return new Response(JSON.stringify({ daily: series }));
    };
    const r = await getRainRisk(19, 72, "2027-07-10", "2026-12-09", fake as typeof fetch);
    expect(r).toMatchObject({ status: "ok", rainyDays: 2, sampleDays: 3 });
  });
  it("reports unavailable on HTTP errors — never invents a number", async () => {
    const r = await getRainRisk(19, 72, "2027-07-10", "2026-12-09", (async () => new Response("x", { status: 500 })) as typeof fetch);
    expect(r.status).toBe("unavailable");
  });
  it("reports unavailable on network failure", async () => {
    const r = await getRainRisk(19, 72, "2027-07-10", "2026-12-09", (async () => { throw new Error("offline"); }) as typeof fetch);
    expect(r).toEqual({ status: "unavailable", reason: "offline" });
  });
  it("adds the live forecast when the event is within 14 days", async () => {
    const fake = async (url: string) =>
      url.includes("forecast") ? new Response(JSON.stringify({ daily: { precipitation_probability_max: [70] } })) : new Response(JSON.stringify({ daily: { time: ["2025-12-15"], precipitation_sum: [0] } }));
    const r = await getRainRisk(19, 72, "2026-12-15", "2026-12-09", fake as typeof fetch);
    expect(r.status === "ok" && r.forecastProbability).toBe(0.7);
  });
});
