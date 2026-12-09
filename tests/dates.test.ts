import { describe, expect, it } from "vitest";
import { addDays, daysBetween, isISODate, prettyDate, toMinutes, todayIST } from "../src/lib/dates";

describe("dates", () => {
  it("validates real calendar dates only", () => {
    expect(isISODate("2027-02-28")).toBe(true);
    expect(isISODate("2027-02-30")).toBe(false);
    expect(isISODate("27-02-2027")).toBe(false);
  });
  it("counts days across months and years", () => {
    expect(daysBetween("2026-12-31", "2027-01-01")).toBe(1);
    expect(daysBetween("2027-03-01", "2027-02-28")).toBe(-1);
  });
  it("adds days", () => expect(addDays("2027-02-27", 2)).toBe("2027-03-01"));
  it("uses IST for today (UTC 20:00 is next day in India)", () => {
    expect(todayIST(new Date("2026-12-09T20:00:00Z"))).toBe("2026-12-10");
  });
  it("parses HH:MM and rejects bad times", () => {
    expect(toMinutes("09:30")).toBe(570);
    expect(toMinutes("24:00")).toBeNaN();
    expect(toMinutes("9am")).toBeNaN();
  });
});
describe("prettyDate", () => {
  it("computes the correct weekday", () => {
    expect(prettyDate("2027-07-10")).toMatch(/Sat/);
    expect(prettyDate("2027-10-29")).toMatch(/Fri/);
  });
});
