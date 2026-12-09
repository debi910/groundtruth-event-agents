import { z } from "zod";
import { CITY_IDS } from "./data/cities";
import { isISODate } from "./dates";

export const EVENT_TYPES = ["wedding", "birthday", "corporate", "college_fest", "community_puja"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_LABELS: Record<EventType, string> = {
  wedding: "Wedding",
  birthday: "Birthday party",
  corporate: "Corporate offsite",
  college_fest: "College fest",
  community_puja: "Community puja / festival",
};

/** Strip control chars and obvious prompt-injection phrasing from free text. */
export function sanitizeText(s: string): string {
  return s
    .replace(/[\u0000-\u001f\u007f<>`]/g, " ")
    .replace(/(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts?)/gi, "[removed]")
    .replace(/\b(system|assistant)\s*:/gi, "[removed]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 300);
}

export const EventInputSchema = z
  .object({
    eventType: z.enum(EVENT_TYPES),
    date: z.string().refine(isISODate, "date must be YYYY-MM-DD"),
    budget: z.number().int().min(5_000).max(100_000_000),
    guests: z.number().int().min(2).max(5_000),
    city: z.enum(CITY_IDS),
    venue: z.enum(["indoor", "outdoor"]),
    food: z.enum(["veg", "nonveg"]),
    notes: z.string().max(300).optional().default("").transform(sanitizeText),
  })
  .strict();
export type EventInput = z.infer<typeof EventInputSchema>;

/* ---------- Agent output contracts (LLM output is validated, never trusted) ---------- */

export const MastermindSchema = z.object({
  summary: z.string().min(1).max(400),
  budgetPercents: z
    .array(z.object({ category: z.string().min(1).max(40), percent: z.number().min(0).max(100), why: z.string().max(160).optional().default("") }))
    .min(3)
    .max(12),
  assignments: z
    .array(z.object({ section: z.enum(["schedule", "budget", "checklist"]), instruction: z.string().min(1).max(300) }))
    .min(1)
    .max(8),
  risks: z.array(z.string().max(200)).max(8).optional().default([]),
});
export type MastermindOut = z.infer<typeof MastermindSchema>;

export const SlotSchema = z.object({
  start: z.string().regex(/^\d{1,2}:\d{2}$/),
  end: z.string().regex(/^\d{1,2}:\d{2}$/),
  activity: z.string().min(1).max(120),
});
export const ChecklistItemSchema = z.object({
  task: z.string().min(1).max(160),
  due: z.string().refine(isISODate, "due must be YYYY-MM-DD"),
  category: z.string().max(40).optional().default("general"),
});
export const WorkhorseSchema = z.object({
  schedule: z.array(SlotSchema).min(1).max(30),
  checklist: z.array(ChecklistItemSchema).min(1).max(40),
});
export type WorkhorseOut = z.infer<typeof WorkhorseSchema>;
export type Slot = z.infer<typeof SlotSchema>;
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;

export const CriticSchema = z.object({
  issues: z
    .array(z.object({ section: z.enum(["schedule", "budget", "checklist"]), message: z.string().min(1).max(240) }))
    .max(5),
});

/** Baseline: the same plan in ONE prompt. */
export const SinglePlanSchema = z.object({
  budgetPercents: MastermindSchema.shape.budgetPercents,
  schedule: WorkhorseSchema.shape.schedule,
  checklist: WorkhorseSchema.shape.checklist,
});
