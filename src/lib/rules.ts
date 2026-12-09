import { allocate, formatINR, type Allocation, type BudgetLine } from "./money";
import { daysBetween, toMinutes } from "./dates";
import type { Grounding } from "./grounding";
import type { ChecklistItem, EventInput, EventType, Slot } from "./schema";

export type Section = "schedule" | "budget" | "checklist";
export type Severity = "error" | "warning";

export interface Issue {
  rule: string;
  section: Section;
  severity: Severity;
  message: string;
  /** "fixable" issues go back to the Workhorse; "human" issues need the user's decision. */
  route: "fixable" | "human";
  source?: string;
}

export interface Plan {
  budgetPercents: Allocation[];
  budget: BudgetLine[];
  schedule: Slot[];
  checklist: ChecklistItem[];
}

export const RAIN_THRESHOLD = 0.3;
export const FOOD_FLOOR_RATIO = 0.7;
export const MIN_CONTINGENCY = 5;

export const LEAD_DAYS: Record<EventType, number> = {
  wedding: 90,
  corporate: 30,
  college_fest: 45,
  community_puja: 30,
  birthday: 14,
};

const REQUIRED_TASKS: Record<EventType, { label: string; re: RegExp }[]> = {
  wedding: [
    { label: "venue booking", re: /venue|banquet|hall|lawn/i },
    { label: "catering", re: /cater|food|menu/i },
    { label: "invitations", re: /invit|card/i },
    { label: "photography", re: /photo|video/i },
    { label: "decor", re: /decor|flower|mandap/i },
  ],
  birthday: [
    { label: "venue", re: /venue|hall|restaurant|home|space/i },
    { label: "food / cake", re: /cake|food|cater|menu/i },
    { label: "invitations", re: /invit/i },
  ],
  corporate: [
    { label: "venue", re: /venue|hotel|resort|space/i },
    { label: "AV / tech setup", re: /\bav\b|audio|projector|mic|tech/i },
    { label: "attendee travel or logistics", re: /travel|transport|logistic|cab|bus/i },
    { label: "catering", re: /cater|food|menu/i },
  ],
  college_fest: [
    { label: "college permission", re: /permission|approval|principal|dean|noc/i },
    { label: "sponsors", re: /sponsor/i },
    { label: "security", re: /security|safety|crowd/i },
    { label: "food stalls / catering", re: /cater|food|stall/i },
  ],
  community_puja: [
    { label: "local permission (police / municipal)", re: /permission|police|municipal|noc|licen/i },
    { label: "priest / pandit", re: /priest|pandit|purohit/i },
    { label: "bhog / food", re: /bhog|prasad|food|cater/i },
    { label: "crowd safety", re: /security|safety|crowd|volunteer/i },
  ],
};

const FOOD_RE = /cater|food|menu|bhog|prasad|f&b|meal|dinner|lunch/i;
const CONTINGENCY_RE = /contingen|buffer|emergenc|reserve|misc/i;
const RAIN_PLAN_RE = /rain|backup|indoor|tent|canopy|waterproof|shamiana|covered/i;
const RAIN_BUDGET_RE = /rain|backup|tent|canopy|waterproof|shamiana|weather|hangar/i;
const EXAM_TASK_RE = /exam|board/i;
export const RAIN_CONTINGENCY_MIN = 10;

export function budgetFromPercents(total: number, percents: Allocation[]): BudgetLine[] {
  return allocate(total, percents);
}

type Add = (i: Issue) => void;

function contingencyPct(plan: Plan): number {
  return plan.budget.filter((b) => CONTINGENCY_RE.test(b.category)).reduce((s, b) => s + b.percent, 0);
}

/** R1: the agent's percentages must add to 100 (code then makes rupees exact) */
function ruleR1(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R1 — the agent's percentages must add to 100 (code then makes rupees exact)
  const pctSum = plan.budgetPercents.reduce((s, b) => s + b.percent, 0);
  if (Math.abs(pctSum - 100) > 0.5)
    add({ rule: "R1 budget-sum", section: "budget", severity: "error", route: "fixable", message: `Budget split adds up to ${pctSum.toFixed(1)}%, not 100%.` });

  const rupeeSum = plan.budget.reduce((s, b) => s + b.amount, 0);
  if (plan.budget.length && rupeeSum !== input.budget)
    add({ rule: "R1 budget-sum", section: "budget", severity: "error", route: "fixable", message: `Budget lines total ${formatINR(rupeeSum)}, but the budget is ${formatINR(input.budget)}.` });
}

/** R2: food money per guest vs the REAL city median per plate */
function ruleR2(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R2 — food money per guest vs the REAL city median per plate
  const food = plan.budget.filter((b) => FOOD_RE.test(b.category)).reduce((s, b) => s + b.amount, 0);
  const perGuest = Math.floor(food / input.guests);
  const floor = Math.round(g.medianPerPlate * FOOD_FLOOR_RATIO);
  const costSrc = g.sources[0]?.url;
  if (g.foodPerGuestCeiling < floor)
    add({
      rule: "R2 food-vs-city-median",
      section: "budget",
      severity: "error",
      route: "human",
      source: costSrc,
      message: `The whole budget is ${formatINR(g.foodPerGuestCeiling)} per guest, below 70% of the ${g.cityName} median plate (${formatINR(g.medianPerPlate)}). No split can fix this: cut the guest list or raise the budget.`,
    });
  else if (food === 0)
    add({ rule: "R2 food-vs-city-median", section: "budget", severity: "error", route: "fixable", message: "No catering / food line in the budget." });
  else if (perGuest < floor)
    add({
      rule: "R2 food-vs-city-median",
      section: "budget",
      severity: "error",
      route: "fixable",
      source: costSrc,
      message: `Food is ${formatINR(perGuest)} per guest, below 70% of the ${g.cityName} median plate of ${formatINR(g.medianPerPlate)} (floor ${formatINR(floor)}).`,
    });
}

/** R3: contingency buffer */
function ruleR3(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R3 — contingency buffer
  const cont = plan.budget.filter((b) => CONTINGENCY_RE.test(b.category)).reduce((s, b) => s + b.percent, 0);
  if (cont < MIN_CONTINGENCY)
    add({ rule: "R3 contingency", section: "budget", severity: "warning", route: "fixable", message: `Contingency is ${cont.toFixed(1)}%; keep at least ${MIN_CONTINGENCY}% for surprises.` });
}

/** R4: checklist dates must be between today and the event */
function ruleR4(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R4 — checklist dates must be between today and the event
  for (const c of plan.checklist) {
    const toEvent = daysBetween(c.due, input.date);
    if (toEvent < 0)
      add({ rule: "R4 due-after-event", section: "checklist", severity: "error", route: "fixable", message: `"${c.task}" is due ${c.due}, after the event (${input.date}).` });
    else if (daysBetween(g.today, c.due) < 0)
      add({ rule: "R4 due-in-past", section: "checklist", severity: "error", route: "fixable", message: `"${c.task}" is due ${c.due}, which is already in the past.` });
  }
}

/** R5: lead time reality check */
function ruleR5(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R5 — lead time reality check
  const need = LEAD_DAYS[input.eventType];
  if (g.daysUntil < 0)
    add({ rule: "R5 lead-time", section: "checklist", severity: "error", route: "human", message: `The event date ${input.date} has already passed.` });
  else if (g.daysUntil < need)
    add({ rule: "R5 lead-time", section: "checklist", severity: "warning", route: "human", message: `Only ${g.daysUntil} days to go; ${need}+ days is typical for this event type. Expect limited vendor choice and higher prices.` });
}

/** R6: day-of schedule must be ordered and non-overlapping */
function ruleR6(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R6 — day-of schedule must be ordered and non-overlapping
  let prevEnd = -1;
  plan.schedule.forEach((s, i) => {
    const a = toMinutes(s.start);
    const b = toMinutes(s.end);
    if (Number.isNaN(a) || Number.isNaN(b)) {
      add({ rule: "R6 schedule", section: "schedule", severity: "error", route: "fixable", message: `Slot ${i + 1} "${s.activity}" has an invalid time.` });
      return;
    }
    if (b <= a) add({ rule: "R6 schedule", section: "schedule", severity: "error", route: "fixable", message: `Slot "${s.activity}" ends (${s.end}) before it starts (${s.start}).` });
    if (a < prevEnd) add({ rule: "R6 schedule", section: "schedule", severity: "error", route: "fixable", message: `Slot "${s.activity}" (${s.start}) overlaps the previous slot.` });
    prevEnd = Math.max(prevEnd, b);
  });
}

/** R7: rain: outdoor + real rain risk => a rain plan must exist */
function ruleR7(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R7 — rain: outdoor + real rain risk => a rain plan must exist
  if (input.venue === "outdoor" && g.rain.status === "ok") {
    const p = Math.max(g.rain.probability, g.rain.forecastProbability ?? 0);
    if (p >= RAIN_THRESHOLD && !plan.checklist.some((c) => RAIN_PLAN_RE.test(c.task)))
      add({
        rule: "R7 rain-plan",
        section: "checklist",
        severity: "error",
        route: "fixable",
        source: g.sources[2]?.url,
        message: `Outdoor event with a ${Math.round(p * 100)}% historical chance of rain in ${g.cityName} on this date, but no rain / indoor backup task.`,
      });
  }
}

/** R7b: rain plan must be funded: a backup line, or contingency of at least 10% */
function ruleR7b(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R7b — rain plan must be funded: a backup line, or contingency of at least 10%
  if (input.venue === "outdoor" && g.rain.status === "ok" && Math.max(g.rain.probability, g.rain.forecastProbability ?? 0) >= RAIN_THRESHOLD) {
    const funded = plan.budget.some((b) => RAIN_BUDGET_RE.test(b.category) && b.amount > 0) || contingencyPct(plan) >= RAIN_CONTINGENCY_MIN;
    if (!funded)
      add({
        rule: "R7b rain-budget",
        section: "budget",
        severity: "error",
        route: "fixable",
        source: g.sources[2]?.url,
        message: `Rain is likely but no money is set aside for it: add a tent / indoor backup line or raise contingency to ${RAIN_CONTINGENCY_MIN}%.`,
      });
  }
}

/** R11: CBSE board exam window (official 2027 date sheet) */
function ruleR11(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R11 — CBSE board exam window (official 2027 date sheet)
  if (g.exams.length && !plan.checklist.some((c) => EXAM_TASK_RE.test(c.task)))
    add({
      rule: "R11 exam-clash",
      section: "checklist",
      severity: "warning",
      route: "fixable",
      source: g.sources[3]?.url,
      message: `The date falls during ${g.exams.join(" and ")}. Students and their families may not attend: check with guests or add an exam-aware task.`,
    });
}

/** R8: gazetted holiday clash must be acknowledged */
function ruleR8(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R8 — gazetted holiday clash must be acknowledged
  if (g.holidays.covered && g.holidays.clashes.length) {
    const names = g.holidays.clashes.map((c) => c.holiday.name);
    const handled = plan.checklist.some((c) => /holiday|festival/i.test(c.task) || names.some((n) => c.task.toLowerCase().includes(n.split(" ")[0]!.toLowerCase())));
    if (!handled)
      add({
        rule: "R8 holiday-clash",
        section: "checklist",
        severity: "error",
        route: "fixable",
        source: g.sources[1]?.url,
        message: `The date is within a day of ${names.join(", ")} (gazetted holiday). Vendors, travel and venues get booked out: add an early-booking task.`,
      });
  }
}

/** R9: required tasks for this event type */
function ruleR9(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R9 — required tasks for this event type
  for (const req of REQUIRED_TASKS[input.eventType]) {
    if (!plan.checklist.some((c) => req.re.test(c.task) || req.re.test(c.category)))
      add({ rule: "R9 coverage", section: "checklist", severity: "warning", route: "fixable", message: `Checklist is missing ${req.label}.` });
  }
}

/** R10: minimum depth */
function ruleR10(plan: Plan, input: EventInput, g: Grounding, add: Add): void {
// R10 — minimum depth
  if (plan.schedule.length < 4) add({ rule: "R10 depth", section: "schedule", severity: "warning", route: "fixable", message: "Day-of schedule has fewer than 4 slots." });
  if (plan.checklist.length < 8) add({ rule: "R10 depth", section: "checklist", severity: "warning", route: "fixable", message: "Checklist has fewer than 8 tasks." });

  
}

const RULES = [ruleR1, ruleR2, ruleR3, ruleR4, ruleR5, ruleR6, ruleR7, ruleR7b, ruleR11, ruleR8, ruleR9, ruleR10];

/** Deterministic Devil's Advocate checks. Pure function: same plan + facts => same issues. */
export function runRules(plan: Plan, input: EventInput, g: Grounding): Issue[] {
  const issues: Issue[] = [];
  for (const rule of RULES) rule(plan, input, g, (i) => issues.push(i));
  return issues;
}

export function scoreIssues(issues: Issue[]) {
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.length - errors;
  return { errors, warnings, total: issues.length, readiness: Math.max(0, 100 - errors * 15 - warnings * 5) };
}
