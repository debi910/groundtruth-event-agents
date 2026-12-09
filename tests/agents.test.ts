import { describe, expect, it } from "vitest";
import { runSingle, runTrio, MAX_ROUNDS } from "../src/lib/agents";
import { fallbackPlan } from "../src/lib/fallback";
import type { Model } from "../src/lib/llm";
import { MASTERMIND_SYSTEM, WORKHORSE_SYSTEM, CRITIC_SYSTEM } from "../src/lib/prompts";
import { baseInput, g, heavyRain } from "./helpers";

const mmGood = { summary: "Plan", budgetPercents: [{ category: "Venue", percent: 28 }, { category: "Catering", percent: 55 }, { category: "Decor", percent: 7 }, { category: "Contingency", percent: 10 }], assignments: [{ section: "checklist", instruction: "do it" }] };
const schedule = [["16:00", "16:30"], ["16:30", "17:30"], ["17:30", "18:00"], ["18:00", "19:00"]].map(([start, end], i) => ({ start, end, activity: `s${i}` }));
const checklist = ["Book venue", "Send invitations", "Order cake and food", "Decor", "Games", "Gifts", "RSVPs", "Setup"].map((task, i) => ({ task, due: `2027-01-${String(10 + i).padStart(2, "0")}`, category: "x" }));
const whBad = { schedule, checklist: [...checklist, { task: "Thank-you notes", due: "2027-03-01", category: "x" }] };
const whGood = { schedule, checklist: [...checklist, { task: "Book waterproof tent as rain backup", due: "2027-01-05", category: "venue" }] };

/** Scripted fake model: records which agent was called. */
function fake(script: { mm: unknown[]; wh: unknown[]; critic?: unknown }) {
  const calls: string[] = [];
  const model: Model = async (system) => {
    if (system === MASTERMIND_SYSTEM) { calls.push("mm"); return { text: JSON.stringify(script.mm.shift() ?? mmGood), provider: "fake" }; }
    if (system === WORKHORSE_SYSTEM) { calls.push("wh"); return { text: JSON.stringify(script.wh.shift() ?? whGood), provider: "fake" }; }
    if (system === CRITIC_SYSTEM) { calls.push("critic"); return { text: JSON.stringify(script.critic ?? { issues: [] }), provider: "fake" }; }
    calls.push("single");
    return { text: JSON.stringify({ budgetPercents: mmGood.budgetPercents, schedule, checklist: whBad.checklist }), provider: "fake" };
  };
  return { model, calls };
}

describe("agent trio", () => {
  it("Mastermind -> Workhorse -> Devil's Advocate, clean plan, no send-back", async () => {
    const i = baseInput();
    const { model, calls } = fake({ mm: [mmGood], wh: [whGood] });
    const r = await runTrio(i, g(i), model);
    expect(calls).toEqual(["mm", "wh", "critic"]);
    expect(r.issues).toEqual([]);
    expect(r.rounds).toBe(0);
  });
  it("sends only the failing section back and fixes it", async () => {
    const i = baseInput({ venue: "outdoor" });
    const { model, calls } = fake({ mm: [mmGood], wh: [whBad, whGood] });
    const r = await runTrio(i, g(i, heavyRain), model);
    expect(r.firstDraftIssues.map((x) => x.rule)).toEqual(expect.arrayContaining(["R4 due-after-event", "R7 rain-plan"]));
    expect(calls).toEqual(["mm", "wh", "wh", "critic"]); // Mastermind NOT re-run: budget was fine
    expect(r.issues).toEqual([]);
    expect(r.rounds).toBe(1);
    expect(r.trace.some((t) => t.action.startsWith("Sent schedule/checklist back to Workhorse"))).toBe(true);
  });
  it("sends budget problems to the Mastermind", async () => {
    const i = baseInput();
    const bad = { ...mmGood, budgetPercents: [{ category: "Venue", percent: 80 }, { category: "Catering", percent: 10 }, { category: "Contingency", percent: 10 }] };
    const { model, calls } = fake({ mm: [bad, mmGood], wh: [whGood] });
    const r = await runTrio(i, g(i), model);
    expect(calls.slice(0, 3)).toEqual(["mm", "wh", "mm"]);
    expect(r.issues).toEqual([]);
  });
  it(`stops after ${MAX_ROUNDS} rounds even if the model keeps failing`, async () => {
    const i = baseInput();
    const { model, calls } = fake({ mm: [mmGood], wh: [whBad, whBad, whBad, whBad] });
    const r = await runTrio(i, g(i), model);
    expect(r.rounds).toBe(MAX_ROUNDS);
    expect(calls.filter((c) => c === "wh")).toHaveLength(1 + MAX_ROUNDS);
    expect(r.issues.length).toBeGreaterThan(0);
  });
  it("never sends 'human' issues back to the agents", async () => {
    const i = baseInput({ budget: 10000, guests: 100 });
    const { model, calls } = fake({ mm: [mmGood], wh: [whGood] });
    const r = await runTrio(i, g(i), model);
    expect(r.issues.some((x) => x.route === "human")).toBe(true);
    expect(calls).toEqual(["mm", "wh", "critic"]);
  });
  it("AI critic notes are advisory and never block", async () => {
    const i = baseInput();
    const { model } = fake({ mm: [mmGood], wh: [whGood], critic: { issues: [{ section: "schedule", message: "Cake before dinner?" }] } });
    const r = await runTrio(i, g(i), model);
    expect(r.advisories).toHaveLength(1);
    expect(r.issues).toEqual([]);
  });
  it("repairs invalid JSON once", async () => {
    const i = baseInput();
    let n = 0;
    const base = fake({ mm: [mmGood], wh: [whGood] }).model;
    const model: Model = async (s, u) => (s === MASTERMIND_SYSTEM && n++ === 0 ? { text: "oops not json", provider: "fake" } : base(s, u));
    const r = await runTrio(i, g(i), model);
    expect(r.llmCalls).toBe(4);
  });
  it("passes the real-world fact sheet to the agents", async () => {
    const i = baseInput({ date: "2027-10-29" });
    let seen = "";
    const base = fake({ mm: [mmGood], wh: [whGood] }).model;
    const model: Model = async (s, u) => { if (s === MASTERMIND_SYSTEM) seen = u; return base(s, u); };
    await runTrio(i, g(i), model);
    expect(seen).toMatch(/Diwali/);
    expect(seen).toMatch(/Median veg price per plate/);
  });
  it("baseline single prompt is scored by the same rules", async () => {
    const i = baseInput();
    const { model } = fake({ mm: [], wh: [] });
    const r = await runSingle(i, g(i), model);
    expect(r.mode).toBe("single");
    expect(r.llmCalls).toBe(1);
    expect(r.issues.map((x) => x.rule)).toContain("R4 due-after-event");
  });
});

describe("rule-based backup", () => {
  it("is labelled and still checked", () => {
    for (const eventType of ["wedding", "birthday", "corporate", "college_fest", "community_puja"] as const) {
      const i = baseInput({ eventType, date: "2027-09-01", budget: 2_000_000, guests: 100 });
      const r = fallbackPlan(i, g(i), "no key");
      expect(r.provider).toBe("rule-based-backup");
      expect(r.plan.budget.reduce((s, b) => s + b.amount, 0)).toBe(i.budget);
      expect(r.issues.filter((x) => x.severity === "error")).toEqual([]);
    }
  });
  it("adds rain and holiday tasks from real data", () => {
    const i = baseInput({ venue: "outdoor", date: "2027-10-29" });
    const tasks = fallbackPlan(i, g(i, heavyRain), "x").plan.checklist.map((c) => c.task).join(" ");
    expect(tasks).toMatch(/rain/);
    expect(tasks).toMatch(/Diwali/);
  });
  it("keeps the split at 100% when it funds a rain tent", () => {
    const i = baseInput({ venue: "outdoor", date: "2027-07-10" });
    const r = fallbackPlan(i, g(i, heavyRain), "x");
    expect(r.plan.budgetPercents.reduce((s, b) => s + b.percent, 0)).toBe(100);
    expect(r.plan.budgetPercents.some((b) => /Rain backup/.test(b.category))).toBe(true);
    expect(r.issues.filter((x) => x.rule === "R1")).toEqual([]);
  });
});

describe("plain baseline", () => {
  it("omits the fact sheet so we can measure what grounding adds", async () => {
    const i = baseInput({ date: "2027-10-29" });
    let seen = "";
    const model: Model = async (_s, u) => { seen = u; return { text: JSON.stringify({ budgetPercents: mmGood.budgetPercents, schedule, checklist }), provider: "fake" }; };
    const r = await runSingle(i, g(i), model, false);
    expect(r.mode).toBe("plain");
    expect(seen).not.toMatch(/FACT SHEET/);
    expect(r.issues.map((x) => x.rule)).toContain("R8 holiday-clash");
  });
});
