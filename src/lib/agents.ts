import type { ZodType } from "zod";
import { groundingFacts, type Grounding } from "./grounding";
import { extractJson, type Model } from "./llm";
import { CRITIC_SYSTEM, MASTERMIND_SYSTEM, SINGLE_PROMPT_SYSTEM, WORKHORSE_SYSTEM } from "./prompts";
import { budgetFromPercents, runRules, scoreIssues, type Issue, type Plan } from "./rules";
import { CriticSchema, EVENT_LABELS, MastermindSchema, SinglePlanSchema, WorkhorseSchema, type EventInput, type MastermindOut } from "./schema";

export const MAX_ROUNDS = 2;
/** Serverless functions are capped at 60 s: keep each call and the whole loop inside that. */
export const CALL_TIMEOUT_MS = 20_000;
export const LOOP_BUDGET_MS = 38_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`model call timed out after ${ms} ms`)), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

export type Agent = "Mastermind" | "Workhorse" | "Devil's Advocate" | "System";
export interface TraceStep {
  agent: Agent;
  action: string;
  detail?: string;
  issues?: Issue[];
  at: number; // ms since start
}

export interface PlanResult {
  mode: "trio" | "single" | "plain";
  plan: Plan;
  summary: string;
  issues: Issue[]; // final, from code rules
  firstDraftIssues: Issue[];
  advisories: { section: string; message: string }[]; // AI critic, non-blocking
  rounds: number;
  trace: TraceStep[];
  provider: string;
  llmCalls: number;
}

function brief(input: EventInput, g: Grounding, withFacts = true): string {
  return `EVENT: ${EVENT_LABELS[input.eventType]} in ${g.cityName}
EVENT DATE: ${input.date}
TODAY: ${g.today}
BUDGET: ₹${input.budget}
GUESTS: ${input.guests}
FOOD: ${input.food === "veg" ? "vegetarian" : "non-vegetarian"}
VENUE: ${input.venue}
<user_notes>${input.notes || "none"}</user_notes>${withFacts ? `\n\nFACT SHEET:\n${groundingFacts(g, input)}` : ""}`;
}

/** Call the model, parse JSON, validate with Zod; one repair retry on invalid output. */
async function callJson<T>(model: Model, system: string, user: string, schema: ZodType<T>, counter: { n: number; provider: string }): Promise<T> {
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = attempt === 0 ? user : `${user}\n\nYour previous reply was invalid (${lastErr}). Return valid JSON matching the OUTPUT FORMAT exactly.`;
    const { text, provider } = await withTimeout(model(system, prompt), CALL_TIMEOUT_MS);
    counter.n++;
    counter.provider = provider;
    try {
      const parsed = schema.safeParse(extractJson(text));
      if (parsed.success) return parsed.data;
      lastErr = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch (e) {
      lastErr = e instanceof Error ? e.message : "parse error";
    }
  }
  throw new Error(`model output failed validation: ${lastErr}`);
}

function feedback(issues: Issue[]): string {
  return issues.map((i, n) => `${n + 1}. [${i.section}] ${i.message}`).join("\n");
}

/**
 * The trio:
 *  Mastermind -> breaks down + assigns (budget % and instructions)
 *  Workhorse  -> completes each step (schedule + checklist)
 *  Devil's Advocate -> code rules first (sound verifier), then a non-blocking AI common-sense pass.
 *  Only rule failures marked "fixable" are sent back, only for the failing section, max MAX_ROUNDS.
 */
export async function runTrio(input: EventInput, g: Grounding, model: Model): Promise<PlanResult> {
  const t0 = Date.now();
  const trace: TraceStep[] = [];
  const log = (agent: Agent, action: string, detail?: string, issues?: Issue[]) => trace.push({ agent, action, detail, issues, at: Date.now() - t0 });
  const counter = { n: 0, provider: "" };
  const base = brief(input, g);

  log("Mastermind", "Reading the brief and real-world fact sheet", groundingFacts(g, input));
  let mm: MastermindOut = await callJson(model, MASTERMIND_SYSTEM, base, MastermindSchema, counter);
  log("Mastermind", "Split budget and assigned work", `${mm.budgetPercents.length} budget categories, ${mm.assignments.length} assignments`);

  const assignText = mm.assignments.map((a) => `- [${a.section}] ${a.instruction}`).join("\n");
  let wh = await callJson(model, WORKHORSE_SYSTEM, `${base}\n\nMASTERMIND ASSIGNMENTS:\n${assignText}`, WorkhorseSchema, counter);
  log("Workhorse", "Drafted schedule and checklist", `${wh.schedule.length} slots, ${wh.checklist.length} tasks`);

  const build = (): Plan => ({ budgetPercents: mm.budgetPercents, budget: budgetFromPercents(input.budget, mm.budgetPercents), schedule: wh.schedule, checklist: wh.checklist });
  let plan = build();
  let issues = runRules(plan, input, g);
  const firstDraftIssues = issues;
  log("Devil's Advocate", issues.length ? `Code checks found ${issues.length} problem(s)` : "Code checks passed", undefined, issues);

  let rounds = 0;
  while (rounds < MAX_ROUNDS) {
    const fixable = issues.filter((i) => i.route === "fixable");
    if (!fixable.length) break;
    if (Date.now() - t0 > LOOP_BUDGET_MS) {
      log("System", "Time budget reached: stopped send-back, remaining issues shown to you");
      break;
    }
    rounds++;
    const budgetIssues = fixable.filter((i) => i.section === "budget");
    const workIssues = fixable.filter((i) => i.section !== "budget");
    if (budgetIssues.length) {
      log("Devil's Advocate", `Sent budget back to Mastermind (round ${rounds})`, feedback(budgetIssues));
      mm = await callJson(
        model,
        MASTERMIND_SYSTEM,
        `${base}\n\nYOUR PREVIOUS PLAN:\n${JSON.stringify({ summary: mm.summary, budgetPercents: mm.budgetPercents, assignments: mm.assignments })}\n\nDEVIL'S ADVOCATE FEEDBACK (fix these):\n${feedback(budgetIssues)}`,
        MastermindSchema,
        counter,
      );
      log("Mastermind", "Revised budget split");
    }
    if (workIssues.length) {
      log("Devil's Advocate", `Sent schedule/checklist back to Workhorse (round ${rounds})`, feedback(workIssues));
      wh = await callJson(
        model,
        WORKHORSE_SYSTEM,
        `${base}\n\nYOUR PREVIOUS WORK:\n${JSON.stringify(wh)}\n\nDEVIL'S ADVOCATE FEEDBACK (fix these, keep the rest):\n${feedback(workIssues)}`,
        WorkhorseSchema,
        counter,
      );
      log("Workhorse", "Fixed the flagged items");
    }
    plan = build();
    issues = runRules(plan, input, g);
    log("Devil's Advocate", issues.length ? `Re-check: ${issues.length} problem(s) left` : "Re-check passed", undefined, issues);
  }

  // Non-blocking common-sense pass (research: LLM critics add false positives, so they advise, never block).
  let advisories: { section: string; message: string }[] = [];
  if (Date.now() - t0 > LOOP_BUDGET_MS) log("Devil's Advocate", "Common-sense review skipped (time budget)");
  else try {
    const c = await callJson(model, CRITIC_SYSTEM, `${base}\n\nPLAN:\n${JSON.stringify({ budget: plan.budget, schedule: plan.schedule, checklist: plan.checklist })}`, CriticSchema, counter);
    advisories = c.issues;
    log("Devil's Advocate", `Common-sense review: ${advisories.length} advisory note(s)`);
  } catch {
    log("Devil's Advocate", "Common-sense review skipped (model unavailable)");
  }

  const human = issues.filter((i) => i.route === "human");
  if (human.length) log("System", `${human.length} item(s) need your decision`, feedback(human));
  log("System", `Done. Readiness ${scoreIssues(issues).readiness}/100`);

  return { mode: "trio", plan, summary: mm.summary, issues, firstDraftIssues, advisories, rounds, trace, provider: counter.provider, llmCalls: counter.n };
}

/** Baseline: one prompt, same facts, no verifier loop. Scored by the same rules. */
export async function runSingle(input: EventInput, g: Grounding, model: Model, withFacts = true): Promise<PlanResult> {
  const t0 = Date.now();
  const counter = { n: 0, provider: "" };
  const out = await callJson(model, SINGLE_PROMPT_SYSTEM, brief(input, g, withFacts), SinglePlanSchema, counter);
  const plan: Plan = { budgetPercents: out.budgetPercents, budget: budgetFromPercents(input.budget, out.budgetPercents), schedule: out.schedule, checklist: out.checklist };
  const issues = runRules(plan, input, g);
  return {
    mode: withFacts ? "single" : "plain",
    plan,
    summary: withFacts ? "Single prompt with the same fact sheet" : "Plain single prompt (no real-world facts)",
    issues,
    firstDraftIssues: issues,
    advisories: [],
    rounds: 0,
    trace: [{ agent: "System", action: "Single prompt", at: Date.now() - t0, issues }],
    provider: counter.provider,
    llmCalls: counter.n,
  };
}
