import { addDays } from "./dates";
import type { Plan } from "./rules";

const compact = (iso: string) => iso.replaceAll("-", "");

/** Google Calendar "add event" deep link for an all-day task. */
export function googleCalendarLink(title: string, isoDate: string, details = ""): string {
  const p = new URLSearchParams({ action: "TEMPLATE", text: title, dates: `${compact(isoDate)}/${compact(addDays(isoDate, 1))}`, details });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export function googleMapsVenueLink(cityName: string, venue: "indoor" | "outdoor", eventLabel: string): string {
  const q = `${venue === "outdoor" ? "lawns" : "banquet halls"} for ${eventLabel} in ${cityName}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

function esc(s: string) {
  return s.replace(/[\;,]/g, (m) => "\\" + m).replace(/\r?\n/g, "\\n");
}

/** RFC 5545 calendar with one all-day VEVENT per checklist task. CRLF line endings. */
export function toICS(plan: Plan, eventTitle: string): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//GroundTruth Event Agents//EN", "CALSCALE:GREGORIAN"];
  plan.checklist.forEach((c, i) => {
    lines.push(
      "BEGIN:VEVENT",
      `UID:gt-${i}-${compact(c.due)}@groundtruth`,
      `DTSTAMP:${compact(c.due)}T000000Z`,
      `DTSTART;VALUE=DATE:${compact(c.due)}`,
      `DTEND;VALUE=DATE:${compact(addDays(c.due, 1))}`,
      `SUMMARY:${esc(`${eventTitle}: ${c.task}`)}`,
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
