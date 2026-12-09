/**
 * Gazetted holidays 2027, Central Government offices (Delhi/New Delhi).
 * Source: DoPT O.M. No. F. No. 12/2/2023-JCA dated 16.07.2026,
 * as reproduced at https://www.staffnews.in/2026/07/list-of-holidays-for-the-year-2027-gazetted.html
 * Coverage: calendar year 2027 only. Dates outside 2027 are reported as "not covered", never guessed.
 */
export interface Holiday {
  date: string; // YYYY-MM-DD
  name: string;
}

export const HOLIDAY_SOURCE = {
  label: "DoPT gazetted holidays 2027 (O.M. 12/2/2023-JCA, 16 Jul 2026)",
  url: "https://www.staffnews.in/2026/07/list-of-holidays-for-the-year-2027-gazetted.html",
  coveredYears: [2027],
};

export const HOLIDAYS_2027: readonly Holiday[] = [
  { date: "2027-01-26", name: "Republic Day" },
  { date: "2027-03-10", name: "Id-ul-Fitr" },
  { date: "2027-03-23", name: "Holi" },
  { date: "2027-03-26", name: "Good Friday" },
  { date: "2027-04-15", name: "Ram Navami" },
  { date: "2027-04-19", name: "Mahavir Jayanti" },
  { date: "2027-05-17", name: "Id-ul-Zuha (Bakrid)" },
  { date: "2027-05-20", name: "Budha Purnima" },
  { date: "2027-06-16", name: "Muharram" },
  { date: "2027-08-15", name: "Independence Day / Milad-un-Nabi" },
  { date: "2027-08-25", name: "Janmashtami (Vaishnav)" },
  { date: "2027-10-02", name: "Mahatma Gandhi's Birthday" },
  { date: "2027-10-09", name: "Dussehra (Vijaya Dashmi)" },
  { date: "2027-10-29", name: "Diwali (Deepavali)" },
  { date: "2027-11-14", name: "Guru Nanak's Birthday" },
  { date: "2027-12-25", name: "Christmas Day" },
];

export type HolidayResult =
  | { covered: false }
  | { covered: true; clashes: { holiday: Holiday; daysApart: number }[] };

/** Holidays on the event date or within `windowDays` either side. */
export function findHolidayClashes(date: string, windowDays = 1): HolidayResult {
  const year = Number(date.slice(0, 4));
  if (!HOLIDAY_SOURCE.coveredYears.includes(year)) return { covered: false };
  const t = Date.parse(date + "T00:00:00Z");
  const clashes = HOLIDAYS_2027.map((holiday) => ({
    holiday,
    daysApart: Math.round((Date.parse(holiday.date + "T00:00:00Z") - t) / 86_400_000),
  })).filter((c) => Math.abs(c.daysApart) <= windowDays);
  return { covered: true, clashes };
}
