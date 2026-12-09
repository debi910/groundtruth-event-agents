"use client";

import { RAIN_INCIDENTS } from "../lib/data/incidents";
import { prettyDate } from "../lib/dates";
import { googleCalendarLink } from "../lib/export";
import type { Grounding } from "../lib/grounding";
import { formatINR } from "../lib/money";
import type { Plan } from "../lib/rules";
import type { EventInput } from "../lib/schema";

const pct = (p: number) => `${Math.round(p * 100)}%`;
const ext = { target: "_blank", rel: "noopener noreferrer" } as const;

function RainCell({ g, planned }: { g: Grounding; planned: EventInput }) {
  const risky = planned.venue === "outdoor" && g.rain.status === "ok" && g.rain.probability >= 0.3;
  return (
    <div><b>Rain on this date</b>
      {g.rain.status === "ok"
        ? <span>{pct(g.rain.probability)} of days ({g.rain.rainyDays}/{g.rain.sampleDays}, {g.rain.years}){g.rain.forecastProbability !== undefined && ` · forecast ${pct(g.rain.forecastProbability)}`}</span>
        : <span>Not available ({g.rain.reason})</span>}
      <a href={g.sources[2]?.url} {...ext}>Open-Meteo</a>
      {risky && (
        <details><summary>Why it matters</summary>
          <ul>{RAIN_INCIDENTS.map((r) => <li key={r.url}><a href={r.url} {...ext}>{r.label}</a></li>)}</ul>
        </details>
      )}
    </div>
  );
}

function holidayText(g: Grounding): string {
  if (!g.holidays.covered) return "Not covered (2027 list only)";
  return g.holidays.clashes.length ? g.holidays.clashes.map((c) => `${c.holiday.name} (${c.holiday.date})`).join(", ") : "None";
}

/** Real-world facts the plan was checked against, each with its source. */
export function FactsPanel({ g, planned, readiness }: { g: Grounding; planned: EventInput; readiness: number }) {
  return (
    <div className="facts" aria-label="Real-world facts used">
      <RainCell g={g} planned={planned} />
      <div><b>Holidays ±1 day</b><span>{holidayText(g)}</span><a href={g.sources[1]?.url} {...ext}>DoPT list</a></div>
      <div><b>CBSE board exams</b><span>{g.exams.length ? g.exams.join(", ") : "No clash"}</span><a href={g.sources[3]?.url} {...ext}>2027 date sheet</a></div>
      <div><b>{g.cityName} median plate</b><span>{formatINR(g.medianPerPlate)} · your budget/guest {formatINR(g.foodPerGuestCeiling)}</span><a href={g.sources[0]?.url} {...ext}>VenueLook</a></div>
      <div><b>Readiness</b><span className="big">{readiness}/100</span><span className="muted">{g.daysUntil} days to go</span></div>
    </div>
  );
}

/** What-if date finder: code-scored nearby dates with one-click re-plan. */
export function WhatIf({ g, planned, busy, onReplan }: { g: Grounding; planned: EventInput; busy: boolean; onReplan: (next: EventInput) => void }) {
  if (!g.alternatives.length) return null;
  const firstHoliday = g.holidays.covered ? g.holidays.clashes[0]?.holiday.name : undefined;
  return (
    <div className="whatif">
      <h3>What if you moved the date? (±2 weeks, same real data, computed by code)</h3>
      <table>
        <thead><tr><th scope="col">Date</th><th scope="col">Rain (10-yr)</th><th scope="col">Holiday</th><th scope="col">Board exams</th><th scope="col"><span className="sr">Action</span></th></tr></thead>
        <tbody>
          <tr className="current"><td>{prettyDate(planned.date)} (yours)</td><td>{g.rain.status === "ok" ? pct(g.rain.probability) : "n/a"}</td><td>{firstHoliday ?? "—"}</td><td>{g.exams.length ? "Yes" : "—"}</td><td /></tr>
          {g.alternatives.map((a) => (
            <tr key={a.date}>
              <td>{prettyDate(a.date)}</td><td>{a.rain === null ? "n/a" : pct(a.rain)}</td><td>{a.holiday ?? "—"}</td><td>{a.exams.length ? "Yes" : "—"}</td>
              <td><button type="button" disabled={busy} onClick={() => onReplan({ ...planned, date: a.date })}>Re-plan for {prettyDate(a.date)}</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Tab = "budget" | "schedule" | "checklist";
interface TablesProps { plan: Plan; planned: EventInput; title: string; tab: Tab; setTab: (t: Tab) => void; editAmount: (i: number, v: number) => void }

function BudgetTable({ plan, planned, editAmount }: Pick<TablesProps, "plan" | "planned" | "editAmount">) {
  return (
    <div role="tabpanel" id="panel-budget" aria-labelledby="tab-budget">
      <p className="muted">Edit any amount: the Devil&apos;s Advocate re-checks instantly.</p>
      <table>
        <thead><tr><th scope="col">Category</th><th scope="col">%</th><th scope="col">Amount (₹)</th></tr></thead>
        <tbody>
          {plan.budget.map((b, i) => (
            <tr key={i}>
              <th scope="row">{b.category}</th>
              <td>{b.percent}</td>
              <td><input aria-label={`Amount for ${b.category}`} type="number" min={0} value={b.amount} onChange={(e) => editAmount(i, Number(e.target.value))} /></td>
            </tr>
          ))}
          <tr><th scope="row">Total</th><td /><td><b>{formatINR(plan.budget.reduce((s, b) => s + b.amount, 0))}</b> of {formatINR(planned.budget)}</td></tr>
        </tbody>
      </table>
    </div>
  );
}

function ScheduleTable({ plan }: { plan: Plan }) {
  return (
    <div role="tabpanel" id="panel-schedule" aria-labelledby="tab-schedule">
      <table>
        <thead><tr><th scope="col">Start</th><th scope="col">End</th><th scope="col">Activity</th></tr></thead>
        <tbody>{plan.schedule.map((s, i) => <tr key={i}><td>{s.start}</td><td>{s.end}</td><td>{s.activity}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function ChecklistTable({ plan, title }: { plan: Plan; title: string }) {
  return (
    <div role="tabpanel" id="panel-checklist" aria-labelledby="tab-checklist">
      <table>
        <thead><tr><th scope="col">Due</th><th scope="col">Task</th><th scope="col">Calendar</th></tr></thead>
        <tbody>
          {plan.checklist.map((c, i) => (
            <tr key={i}><td><time dateTime={c.due}>{prettyDate(c.due)}</time></td><td>{c.task}</td>
              <td><a href={googleCalendarLink(`${title}: ${c.task}`, c.due)} {...ext} aria-label={`Add "${c.task}" to Google Calendar`}>Add</a></td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Budget / schedule / checklist tabs (ARIA tab pattern). */
export function PlanTables({ plan, planned, title, tab, setTab, editAmount }: TablesProps) {
  return (
    <>
      <div role="tablist" aria-label="Plan sections" className="tabs">
        {(["budget", "schedule", "checklist"] as const).map((t) => (
          <button key={t} role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls={`panel-${t}`} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>
        ))}
      </div>
      {tab === "budget" && <BudgetTable plan={plan} planned={planned} editAmount={editAmount} />}
      {tab === "schedule" && <ScheduleTable plan={plan} />}
      {tab === "checklist" && <ChecklistTable plan={plan} title={title} />}
    </>
  );
}
