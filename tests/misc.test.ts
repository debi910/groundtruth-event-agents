import { describe, expect, it } from "vitest";
import { LRU, RateLimiter } from "../src/lib/guard";
import { googleCalendarLink, googleMapsVenueLink, toICS } from "../src/lib/export";
import { planEvent } from "../src/lib/service";
import { SAMPLES } from "../src/lib/samples";
import { EventInputSchema } from "../src/lib/schema";
import { TODAY } from "./helpers";

describe("guards", () => {
  it("rate limiter blocks after the limit and resets after the window", () => {
    const rl = new RateLimiter(2, 1000);
    expect(rl.check("a", 0).ok).toBe(true);
    expect(rl.check("a", 1).ok).toBe(true);
    expect(rl.check("a", 2).ok).toBe(false);
    expect(rl.check("b", 2).ok).toBe(true);
    expect(rl.check("a", 1001).ok).toBe(true);
  });
  it("LRU evicts the least recently used", () => {
    const c = new LRU<number>(2);
    c.set("a", 1); c.set("b", 2); c.get("a"); c.set("c", 3);
    expect(c.get("b")).toBeUndefined();
    expect(c.get("a")).toBe(1);
  });
});

describe("exports", () => {
  it("builds a Google Calendar all-day link", () => {
    const u = new URL(googleCalendarLink("Book venue", "2027-01-31"));
    expect(u.hostname).toBe("calendar.google.com");
    expect(u.searchParams.get("dates")).toBe("20270131/20270201");
  });
  it("builds a Google Maps search link", () => expect(googleMapsVenueLink("Pune", "outdoor", "Wedding")).toContain("lawns%20for%20Wedding%20in%20Pune"));
  it("writes valid ICS with CRLF and escaping", () => {
    const ics = toICS({ budgetPercents: [], budget: [], schedule: [], checklist: [{ task: "Venue, decor; lights", due: "2027-01-02", category: "x" }] }, "Wedding");
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics).toContain(String.raw`SUMMARY:Wedding: Venue\, decor\; lights`);
    expect(ics).toContain("DTEND;VALUE=DATE:20270103");
  });
});

describe("service", () => {
  it("all samples are valid inputs", () => SAMPLES.forEach((s) => expect(EventInputSchema.safeParse(s.input).success).toBe(true)));
  it("uses the labelled backup with no model and marks rain unavailable when offline", async () => {
    const offline = (async () => { throw new Error("offline"); }) as typeof fetch;
    const out = await planEvent(SAMPLES[1]!.input, "trio", { model: null, fetcher: offline, today: TODAY });
    expect(out.result.provider).toBe("rule-based-backup");
    expect(out.grounding.rain.status).toBe("unavailable");
    expect(out.grounding.holidays.covered && out.grounding.holidays.clashes[0]?.holiday.name).toMatch(/Diwali/);
  });
});
