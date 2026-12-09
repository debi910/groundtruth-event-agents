import { describe, expect, it } from "vitest";
import { CITIES, getCity, medianPerPlate } from "../src/lib/data/cities";
import { findHolidayClashes, HOLIDAYS_2027 } from "../src/lib/data/holidays";

describe("holiday data (DoPT 2027)", () => {
  it("has 16 dated entries (Independence Day and Milad-un-Nabi share 15 Aug)", () => expect(HOLIDAYS_2027).toHaveLength(16));
  it("finds Diwali on 29 Oct 2027", () => {
    const r = findHolidayClashes("2027-10-29");
    expect(r.covered && r.clashes[0]?.holiday.name).toMatch(/Diwali/);
  });
  it("finds a clash one day either side", () => {
    const r = findHolidayClashes("2027-03-24");
    expect(r.covered && r.clashes.map((c) => c.daysApart)).toEqual([-1]);
  });
  it("reports no clash on an ordinary day", () => {
    const r = findHolidayClashes("2027-02-10");
    expect(r.covered && r.clashes).toEqual([]);
  });
  it("says 'not covered' outside 2027 instead of guessing", () => {
    expect(findHolidayClashes("2028-10-29")).toEqual({ covered: false });
  });
});

describe("city price data (VenueLook Dec 2026)", () => {
  it("has 12 cities with positive medians", () => {
    expect(CITIES).toHaveLength(12);
    CITIES.forEach((c) => expect(c.vegPerPlate).toBeGreaterThan(0));
  });
  it("Delhi is the most expensive and Hyderabad the cheapest", () => {
    expect(getCity("delhi")!.vegPerPlate).toBe(1300);
    expect(getCity("hyderabad")!.vegPerPlate).toBe(900);
  });
  it("derives non-veg from the national ratio", () => {
    expect(medianPerPlate(getCity("mumbai")!, "nonveg")).toBe(1250);
    expect(medianPerPlate(getCity("mumbai")!, "veg")).toBe(1050);
  });
});
