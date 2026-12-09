import { describe, expect, it } from "vitest";
import { allocate, formatINR } from "../src/lib/money";

describe("allocate (largest remainder)", () => {
  it("sums exactly to the total", () => {
    const out = allocate(100001, [{ category: "a", percent: 33.3 }, { category: "b", percent: 33.3 }, { category: "c", percent: 33.4 }]);
    expect(out.reduce((s, b) => s + b.amount, 0)).toBe(100001);
  });
  it("normalises percentages that do not add to 100", () => {
    const out = allocate(1000, [{ category: "a", percent: 30 }, { category: "b", percent: 30 }]);
    expect(out.map((b) => b.amount)).toEqual([500, 500]);
    expect(out[0]!.percent).toBe(50);
  });
  it("treats negative and NaN percentages as zero", () => {
    const out = allocate(900, [{ category: "a", percent: -10 }, { category: "b", percent: NaN }, { category: "c", percent: 10 }]);
    expect(out.map((b) => b.amount)).toEqual([0, 0, 900]);
  });
  it("returns [] for empty input or zero sum", () => {
    expect(allocate(1000, [])).toEqual([]);
    expect(allocate(1000, [{ category: "a", percent: 0 }])).toEqual([]);
  });
  it("rejects non-integer totals", () => {
    expect(() => allocate(10.5, [{ category: "a", percent: 100 }])).toThrow();
  });
  it("gives every rupee for many awkward splits", () => {
    for (const total of [7, 99, 12345, 800000]) {
      const out = allocate(total, [1, 2, 3, 4, 5, 6, 7].map((p) => ({ category: String(p), percent: p })));
      expect(out.reduce((s, b) => s + b.amount, 0)).toBe(total);
    }
  });
  it("formats rupees in Indian grouping", () => {
    expect(formatINR(800000)).toBe("₹8,00,000");
  });
});
