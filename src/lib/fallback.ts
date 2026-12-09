import { addDays, daysBetween } from "./dates";
import type { Grounding } from "./grounding";
import { budgetFromPercents, runRules, scoreIssues, type Plan } from "./rules";
import type { EventInput, EventType } from "./schema";
import type { PlanResult } from "./agents";

/**
 * Rule-based backup used ONLY when no AI provider is reachable. Clearly labelled in the UI.
 * Deterministic templates; still checked by the same Devil's Advocate rules.
 */
const SPLITS: Record<EventType, [string, number][]> = {
  wedding: [["Venue", 22], ["Catering", 38], ["Decor", 12], ["Photography", 8], ["Attire & makeup", 8], ["Invitations", 2], ["Entertainment", 4], ["Contingency", 6]],
  birthday: [["Venue", 25], ["Food & cake", 45], ["Decor", 10], ["Entertainment", 8], ["Invitations & return gifts", 6], ["Contingency", 6]],
  corporate: [["Venue", 30], ["Catering", 30], ["AV & tech", 12], ["Travel & logistics", 15], ["Swag & printing", 6], ["Contingency", 7]],
  college_fest: [["Venue & stage", 20], ["Food stalls", 25], ["Sound & lights", 20], ["Security", 10], ["Marketing", 10], ["Prizes", 8], ["Contingency", 7]],
  community_puja: [["Pandal & venue", 28], ["Bhog & food", 32], ["Priest & puja items", 10], ["Lighting & sound", 12], ["Security & volunteers", 8], ["Contingency", 10]],
};

const TASKS: Record<EventType, [string, number, string][]> = {
  // [task, fraction of lead time elapsed (0 = today, 1 = event day), category]
  wedding: [["Book venue / banquet hall", 0.05, "venue"], ["Shortlist and book caterer, fix menu", 0.15, "catering"], ["Book photographer and videographer", 0.2, "photography"], ["Finalise decor and mandap design", 0.35, "decor"], ["Send invitations", 0.45, "invitations"], ["Book makeup artist and finalise outfits", 0.5, "attire"], ["Arrange guest transport and stay", 0.6, "logistics"], ["Confirm final guest count with caterer", 0.85, "catering"], ["Pay vendor advances and keep receipts", 0.9, "finance"], ["Day-before walkthrough at venue", 0.97, "venue"]],
  birthday: [["Book venue or prepare home space", 0.1, "venue"], ["Send invitations", 0.25, "invitations"], ["Order cake and fix food menu", 0.5, "food"], ["Arrange decor and balloons", 0.6, "decor"], ["Book entertainer / games", 0.6, "entertainment"], ["Buy return gifts", 0.7, "gifts"], ["Confirm RSVPs and final headcount", 0.85, "guests"], ["Collect cake and set up venue", 1, "food"]],
  corporate: [["Book venue / resort", 0.05, "venue"], ["Plan attendee travel and transport", 0.2, "logistics"], ["Finalise agenda and speakers", 0.3, "agenda"], ["Book AV, projector and mics", 0.4, "av"], ["Fix catering menu", 0.5, "catering"], ["Order swag and printing", 0.6, "swag"], ["Send final agenda to attendees", 0.85, "comms"], ["AV and tech rehearsal at venue", 0.97, "av"]],
  college_fest: [["Get permission from principal / dean", 0.05, "permission"], ["Approach sponsors", 0.15, "sponsors"], ["Book stage, sound and lights", 0.3, "production"], ["Open registrations and publicise", 0.35, "marketing"], ["Allot food stalls", 0.5, "food"], ["Arrange security and crowd plan", 0.6, "security"], ["Buy prizes and certificates", 0.75, "prizes"], ["Volunteer briefing", 0.9, "volunteers"]],
  community_puja: [["Apply for police and municipal permission", 0.05, "permission"], ["Book priest / pandit", 0.15, "priest"], ["Book pandal and lighting", 0.25, "pandal"], ["Plan bhog menu and order supplies", 0.5, "food"], ["Arrange volunteers and crowd safety", 0.6, "safety"], ["Collect contributions and keep accounts", 0.7, "finance"], ["Buy puja items", 0.85, "puja"], ["Final volunteer briefing", 0.95, "safety"]],
};

const SCHEDULE: Record<EventType, [string, string, string][]> = {
  wedding: [["09:00", "11:00", "Haldi"], ["11:30", "13:00", "Guests arrive, welcome drinks"], ["13:00", "15:00", "Lunch"], ["17:00", "19:00", "Baraat and welcome"], ["19:00", "21:00", "Wedding ceremony"], ["21:00", "23:00", "Dinner and reception"]],
  birthday: [["16:00", "16:30", "Guests arrive"], ["16:30", "17:30", "Games and activities"], ["17:30", "18:00", "Cake cutting"], ["18:00", "19:00", "Snacks and dinner"], ["19:00", "19:30", "Return gifts and goodbye"]],
  corporate: [["09:00", "09:30", "Registration and breakfast"], ["09:30", "11:00", "Keynote and leadership update"], ["11:15", "13:00", "Breakout workshops"], ["13:00", "14:00", "Lunch"], ["14:00", "16:30", "Team activity"], ["16:30", "17:00", "Wrap-up"]],
  college_fest: [["09:00", "10:00", "Inauguration"], ["10:00", "13:00", "Competitions round 1"], ["13:00", "14:00", "Lunch / food stalls"], ["14:00", "17:00", "Competitions finals"], ["17:30", "18:30", "Prize distribution"], ["19:00", "21:30", "Cultural night"]],
  community_puja: [["06:00", "07:00", "Priest arrives, setup"], ["07:00", "09:00", "Morning puja"], ["09:00", "10:30", "Prasad distribution"], ["12:00", "14:00", "Bhog"], ["18:00", "19:30", "Evening aarti"], ["19:30", "21:30", "Cultural programme"]],
};

export function fallbackPlan(input: EventInput, g: Grounding, reason: string): PlanResult {
  const lead = Math.max(0, daysBetween(g.today, input.date));
  const checklist = TASKS[input.eventType].map(([task, f, category]) => ({ task, due: addDays(g.today, Math.round(lead * f)), category }));
  if (input.venue === "outdoor" && g.rain.status === "ok" && g.rain.probability >= 0.3)
    checklist.push({ task: "Book a waterproof tent / indoor backup for rain", due: addDays(g.today, Math.round(lead * 0.3)), category: "venue" });
  if (g.holidays.covered && g.holidays.clashes.length)
    checklist.push({ task: `Book vendors early: date is near ${g.holidays.clashes[0]!.holiday.name} (holiday)`, due: addDays(g.today, Math.round(lead * 0.1)), category: "vendors" });
  const budgetPercents = SPLITS[input.eventType].map(([category, percent]) => ({ category, percent }));
  if (input.venue === "outdoor" && g.rain.status === "ok" && g.rain.probability >= 0.3) {
    // Fund the tent from the largest line so the split still totals 100%.
    const largest = budgetPercents.reduce((a, b) => (b.percent > a.percent ? b : a));
    largest.percent -= 6;
    budgetPercents.push({ category: "Rain backup (tent)", percent: 6 });
  }
  if (g.exams.length)
    checklist.push({ task: `Check guests' board exam dates (${g.exams[0]})`, due: addDays(g.today, Math.round(lead * 0.2)), category: "guests" });
  const plan: Plan = {
    budgetPercents,
    budget: budgetFromPercents(input.budget, budgetPercents),
    schedule: SCHEDULE[input.eventType].map(([start, end, activity]) => ({ start, end, activity })),
    checklist: checklist.sort((a, b) => a.due.localeCompare(b.due)),
  };
  const issues = runRules(plan, input, g);
  return {
    mode: "trio",
    plan,
    summary: `Rule-based backup plan (AI unavailable: ${reason}). Readiness ${scoreIssues(issues).readiness}/100.`,
    issues,
    firstDraftIssues: issues,
    advisories: [],
    rounds: 0,
    trace: [{ agent: "System", action: "AI unavailable, used labelled rule-based backup", detail: reason, at: 0, issues }],
    provider: "rule-based-backup",
    llmCalls: 0,
  };
}
