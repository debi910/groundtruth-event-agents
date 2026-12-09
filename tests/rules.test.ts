import { describe, expect, it } from "vitest";
import { budgetFromPercents, runRules, scoreIssues, type Plan } from "../src/lib/rules";
import type { EventInput } from "../src/lib/schema";
import { baseInput, g, heavyRain } from "./helpers";

const goodChecklist = [
  { task: "Book venue", due: "2026-12-20", category: "venue" },
  { task: "Send invitations", due: "2027-01-05", category: "invitations" },
  { task: "Order cake and food menu", due: "2027-01-20", category: "food" },
  { task: "Decor", due: "2027-01-25", category: "decor" },
  { task: "Entertainer", due: "2027-01-28", category: "fun" },
  { task: "Return gifts", due: "2027-02-01", category: "gifts" },
  { task: "Confirm RSVPs", due: "2027-02-05", category: "guests" },
  { task: "Set up venue", due: "2027-02-10", category: "venue" },
];
const goodSchedule = [
  { start: "16:00", end: "16:30", activity: "Arrive" },
  { start: "16:30", end: "17:30", activity: "Games" },
  { start: "17:30", end: "18:00", activity: "Cake" },
  { start: "18:00", end: "19:00", activity: "Dinner" },
];
function mk(input: EventInput, o: Partial<Plan> = {}): Plan {
  const budgetPercents = o.budgetPercents ?? [{ category: "Venue", percent: 30 }, { category: "Catering", percent: 55 }, { category: "Decor", percent: 9 }, { category: "Contingency", percent: 6 }];
  return { budgetPercents, budget: budgetFromPercents(input.budget, budgetPercents), schedule: goodSchedule, checklist: goodChecklist, ...o };
}
const rules = (issues: { rule: string }[]) => issues.map((i) => i.rule);

describe("Devil's Advocate rules", () => {
  it("passes a sound plan", () => {
    const i = baseInput();
    expect(runRules(mk(i), i, g(i))).toEqual([]);
  });
  it("R1: flags percentages that do not add to 100", () => {
    const i = baseInput();
    const p = mk(i, { budgetPercents: [{ category: "Venue", percent: 40 }, { category: "Catering", percent: 55 }, { category: "Contingency", percent: 10 }] });
    expect(rules(runRules(p, i, g(i)))).toContain("R1 budget-sum");
  });
  it("R1: flags rupee lines that do not add to the budget (user edit)", () => {
    const i = baseInput();
    const p = mk(i);
    p.budget = p.budget.map((b, n) => (n === 0 ? { ...b, amount: b.amount + 5000 } : b));
    expect(runRules(p, i, g(i)).find((x) => x.rule === "R1 budget-sum")?.message).toMatch(/total/);
  });
  it("R2: flags food per guest below 70% of the city median (fixable)", () => {
    const i = baseInput();
    const p = mk(i, { budgetPercents: [{ category: "Venue", percent: 70 }, { category: "Catering", percent: 20 }, { category: "Contingency", percent: 10 }] });
    const issue = runRules(p, i, g(i)).find((x) => x.rule === "R2 food-vs-city-median");
    expect(issue?.route).toBe("fixable");
    expect(issue?.source).toContain("venuelook");
  });
  it("R2: escalates to the human when the whole budget per guest is too low", () => {
    const i = baseInput({ budget: 200000, guests: 500, eventType: "college_fest" });
    const issue = runRules(mk(i), i, g(i)).find((x) => x.rule === "R2 food-vs-city-median");
    expect(issue?.route).toBe("human");
  });
  it("R2: flags a budget with no food line", () => {
    const i = baseInput();
    const p = mk(i, { budgetPercents: [{ category: "Venue", percent: 94 }, { category: "Contingency", percent: 6 }] });
    expect(runRules(p, i, g(i)).find((x) => x.rule === "R2 food-vs-city-median")?.message).toMatch(/No catering/);
  });
  it("R3: wants at least 5% contingency", () => {
    const i = baseInput();
    const p = mk(i, { budgetPercents: [{ category: "Venue", percent: 40 }, { category: "Catering", percent: 60 }] });
    expect(rules(runRules(p, i, g(i)))).toContain("R3 contingency");
  });
  it("R4: flags tasks due after the event", () => {
    const i = baseInput();
    const p = mk(i, { checklist: [...goodChecklist, { task: "Thank-you notes", due: "2027-02-12", category: "x" }] });
    expect(rules(runRules(p, i, g(i)))).toContain("R4 due-after-event");
  });
  it("R4: flags tasks due in the past", () => {
    const i = baseInput();
    const p = mk(i, { checklist: [...goodChecklist, { task: "Book DJ", due: "2026-11-01", category: "x" }] });
    expect(rules(runRules(p, i, g(i)))).toContain("R4 due-in-past");
  });
  it("R5: warns the human when lead time is short", () => {
    const i = baseInput({ eventType: "wedding", date: "2027-01-15" });
    const issue = runRules(mk(i), i, g(i)).find((x) => x.rule === "R5 lead-time");
    expect(issue?.route).toBe("human");
  });
  it("R5: errors when the date has passed", () => {
    const i = baseInput({ date: "2026-12-01" });
    expect(runRules(mk(i), i, g(i)).find((x) => x.rule === "R5 lead-time")?.severity).toBe("error");
  });
  it("R6: flags overlapping slots", () => {
    const i = baseInput();
    const p = mk(i, { schedule: [...goodSchedule.slice(0, 3), { start: "17:45", end: "19:00", activity: "Dinner" }] });
    expect(runRules(p, i, g(i)).some((x) => x.rule === "R6 schedule" && /overlaps/.test(x.message))).toBe(true);
  });
  it("R6: flags a slot that ends before it starts", () => {
    const i = baseInput();
    const p = mk(i, { schedule: [...goodSchedule, { start: "21:00", end: "20:00", activity: "Late" }] });
    expect(runRules(p, i, g(i)).some((x) => /ends/.test(x.message))).toBe(true);
  });
  it("R6: flags an invalid time", () => {
    const i = baseInput();
    const p = mk(i, { schedule: [...goodSchedule, { start: "25:00", end: "26:00", activity: "Bad" }] });
    expect(runRules(p, i, g(i)).some((x) => /invalid time/.test(x.message))).toBe(true);
  });
  it("R7: outdoor + real rain risk with no backup is an error", () => {
    const i = baseInput({ venue: "outdoor" });
    const issue = runRules(mk(i), i, g(i, heavyRain)).find((x) => x.rule === "R7 rain-plan");
    expect(issue?.message).toMatch(/80%/);
  });
  it("R7: satisfied by a rain backup task", () => {
    const i = baseInput({ venue: "outdoor" });
    const p = mk(i, { checklist: [...goodChecklist, { task: "Book waterproof tent as rain backup", due: "2027-01-10", category: "venue" }] });
    expect(rules(runRules(p, i, g(i, heavyRain)))).not.toContain("R7 rain-plan");
  });
  it("R7: indoor events are not flagged for rain", () => {
    const i = baseInput({ venue: "indoor" });
    expect(rules(runRules(mk(i), i, g(i, heavyRain)))).not.toContain("R7 rain-plan");
  });
  it("R7: no rain rule when rain data is unavailable (missing stays missing)", () => {
    const i = baseInput({ venue: "outdoor" });
    expect(rules(runRules(mk(i), i, g(i, { status: "unavailable", reason: "x" })))).not.toContain("R7 rain-plan");
  });
  it("R8: flags a Diwali clash and accepts a holiday task", () => {
    const i = baseInput({ date: "2027-10-29" });
    const p = mk(i, { checklist: goodChecklist.map((c) => ({ ...c, due: "2027-10-01" })) });
    expect(rules(runRules(p, i, g(i)))).toContain("R8 holiday-clash");
    p.checklist.push({ task: "Book caterer early: Diwali week", due: "2027-01-10", category: "vendors" });
    expect(rules(runRules(p, i, g(i)))).not.toContain("R8 holiday-clash");
  });
  it("R9: wedding checklist must cover photography", () => {
    const i = baseInput({ eventType: "wedding", date: "2027-06-01" });
    const msgs = runRules(mk(i), i, g(i)).filter((x) => x.rule === "R9 coverage").map((x) => x.message);
    expect(msgs.join(" ")).toMatch(/photography/);
  });
  it("R9: community puja needs local permission and a priest", () => {
    const i = baseInput({ eventType: "community_puja" });
    const msgs = runRules(mk(i), i, g(i)).filter((x) => x.rule === "R9 coverage").map((x) => x.message).join(" ");
    expect(msgs).toMatch(/permission/);
    expect(msgs).toMatch(/priest/);
  });
  it("R10: flags thin plans", () => {
    const i = baseInput();
    const p = mk(i, { schedule: goodSchedule.slice(0, 2), checklist: goodChecklist.slice(0, 3) });
    expect(runRules(p, i, g(i)).filter((x) => x.rule === "R10 depth")).toHaveLength(2);
  });
  it("is deterministic", () => {
    const i = baseInput({ venue: "outdoor", date: "2027-10-29" });
    expect(runRules(mk(i), i, g(i, heavyRain))).toEqual(runRules(mk(i), i, g(i, heavyRain)));
  });
  it("scores readiness from errors and warnings", () => {
    expect(scoreIssues([])).toMatchObject({ readiness: 100, total: 0 });
    expect(scoreIssues([{ rule: "x", section: "budget", severity: "error", route: "fixable", message: "" }, { rule: "y", section: "budget", severity: "warning", route: "fixable", message: "" }]).readiness).toBe(80);
  });
});

describe("research-backed checks", () => {
  it("R7b: rainy outdoor plan with no backup money fails", () => {
    const i = baseInput({ venue: "outdoor" });
    const p = mk(i, { checklist: [...goodChecklist, { task: "Book rain backup tent", due: "2027-01-10", category: "venue" }] });
    expect(rules(runRules(p, i, g(i, heavyRain)))).toContain("R7b rain-budget");
  });
  it("R7b: a tent line in the budget satisfies it", () => {
    const i = baseInput({ venue: "outdoor" });
    const p = mk(i, {
      budgetPercents: [{ category: "Venue", percent: 25 }, { category: "Catering", percent: 55 }, { category: "Rain backup tent", percent: 8 }, { category: "Decor", percent: 6 }, { category: "Contingency", percent: 6 }],
      checklist: [...goodChecklist, { task: "Book rain backup tent", due: "2027-01-10", category: "venue" }],
    });
    expect(rules(runRules(p, i, g(i, heavyRain)))).not.toContain("R7b rain-budget");
  });
  it("R7b: 10% contingency also satisfies it", () => {
    const i = baseInput({ venue: "outdoor" });
    const p = mk(i, { budgetPercents: [{ category: "Venue", percent: 30 }, { category: "Catering", percent: 60 }, { category: "Contingency", percent: 10 }] });
    expect(rules(runRules(p, i, g(i, heavyRain)))).not.toContain("R7b rain-budget");
  });
  it("R11: flags a date inside the CBSE 2027 board exam window", () => {
    const i = baseInput({ date: "2027-02-20", eventType: "college_fest" });
    const issue = runRules(mk(i), i, g(i)).find((x) => x.rule === "R11 exam-clash");
    expect(issue?.message).toMatch(/Class 10/);
    expect(issue?.source).toContain("newsonair");
  });
  it("R11: Class 12 window runs to 9 April", () => {
    const i = baseInput({ date: "2027-04-09" });
    expect(g(i).exams).toEqual(["CBSE Class 12 board exams"]);
    expect(g(baseInput({ date: "2027-04-10" })).exams).toEqual([]);
  });
  it("R11: satisfied by an exam-aware task", () => {
    const i = baseInput({ date: "2027-02-20" });
    const p = mk(i, { checklist: [...goodChecklist.map((c) => ({ ...c, due: "2027-01-15" })), { task: "Check guests' board exam dates", due: "2027-01-05", category: "guests" }] });
    expect(rules(runRules(p, i, g(i)))).not.toContain("R11 exam-clash");
  });
});

describe("what-if date finder", () => {
  const nearby = (p: Record<string, number>) => ({ ...heavyRain, nearby: Object.entries(p).map(([date, probability]) => ({ date, probability })) });
  it("ranks drier, clash-free dates first for outdoor events", () => {
    const i = baseInput({ venue: "outdoor", date: "2027-07-10" });
    const alts = g(i, nearby({ "2027-07-10": 0.9, "2027-07-03": 0.2, "2027-07-17": 0.5, "2027-07-05": 0.4 })).alternatives;
    expect(alts.map((a) => a.date)).toEqual(["2027-07-03", "2027-07-05", "2027-07-17"]);
  });
  it("penalises holiday and exam dates", () => {
    const i = baseInput({ venue: "indoor", date: "2027-10-27" });
    const alts = g(i, nearby({ "2027-10-29": 0, "2027-10-28": 0 })).alternatives;
    expect(alts[0]!.date).toBe("2027-10-28");
    expect(alts[1]).toMatchObject({ date: "2027-10-29", holiday: "Diwali (Deepavali)", risk: 0.3 });
  });
  it("never suggests past dates and returns none without rain data", () => {
    const i = baseInput({ date: "2026-12-12" });
    expect(g(i, nearby({ "2026-12-01": 0, "2026-12-15": 0 })).alternatives.map((a) => a.date)).toEqual(["2026-12-15"]);
    expect(g(i, { status: "unavailable", reason: "x" }).alternatives).toEqual([]);
  });
});
