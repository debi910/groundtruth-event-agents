import type { EventInput } from "./schema";

export interface Sample {
  id: string;
  label: string;
  why: string;
  input: EventInput;
}

/** Each sample is chosen to trigger a different real-data check. */
export const SAMPLES: Sample[] = [
  {
    id: "mumbai-monsoon",
    label: "Mumbai lawn wedding, July",
    why: "Real 10-year rain records for that date force an indoor backup.",
    input: { eventType: "wedding", date: "2027-07-10", budget: 800000, guests: 200, city: "mumbai", venue: "outdoor", food: "veg", notes: "Sangeet and wedding on the same day" },
  },
  {
    id: "delhi-diwali",
    label: "Delhi birthday on Diwali",
    why: "Clashes with a gazetted holiday; tight food money vs Delhi's plate median.",
    input: { eventType: "birthday", date: "2027-10-29", budget: 60000, guests: 40, city: "delhi", venue: "indoor", food: "nonveg", notes: "Turning 30" },
  },
  {
    id: "pune-fest",
    label: "Pune college fest, tiny budget",
    why: "Budget per head is below what any split can fix, so it asks you to decide.",
    input: { eventType: "college_fest", date: "2027-02-20", budget: 200000, guests: 500, city: "pune", venue: "outdoor", food: "veg", notes: "" },
  },
];
