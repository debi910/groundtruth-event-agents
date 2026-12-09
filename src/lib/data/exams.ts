/**
 * CBSE Class 10 / 12 board examinations 2027 (main phase).
 * Source: All India Radio News, "CBSE releases 2027 board exam date sheet" (6–7 Nov 2026):
 * https://newsonair.gov.in/cbse-releases-2027-board-exam-date-sheet-exams-begin-16th-february/
 * Class 10: 16 Feb – 9 Mar 2027. Class 12: 16 Feb – 9 Apr 2027.
 */
export const EXAM_SOURCE = {
  label: "CBSE 2027 board exam date sheet (All India Radio, Nov 2026)",
  url: "https://newsonair.gov.in/cbse-releases-2027-board-exam-date-sheet-exams-begin-16th-february/",
};

export const CBSE_2027 = [
  { name: "CBSE Class 10 board exams", start: "2027-02-16", end: "2027-03-09" },
  { name: "CBSE Class 12 board exams", start: "2027-02-16", end: "2027-04-09" },
] as const;

/** Exam windows that contain the date (ISO strings compare lexically). */
export function examClashes(date: string): string[] {
  return CBSE_2027.filter((e) => date >= e.start && date <= e.end).map((e) => e.name);
}
