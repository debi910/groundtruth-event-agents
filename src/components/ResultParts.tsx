"use client";

import { RAIN_INCIDENTS } from "../lib/data/incidents";
import { prettyDate } from "../lib/dates";
import { googleCalendarLink } from "../lib/export";
import type { Grounding } from "../lib/grounding";
import { formatINR } from "../lib/money";
import type { Plan } from "../lib/rules";
import type { EventInput } from "../lib/schema";
import type { ReactNode } from "react";
import { BudgetBar, Icon } from "./Visuals";

const pct = (p: number) => `${Math.round(p * 100)}%`;
const ext = { target: "_blank", rel: "noopener noreferrer" } as const;

function Tile({ icon, label, value, tone, href, src, children }: { icon: ReactNode; label: string; value: string; tone: "ok" | "warn" | "na"; href?: string; src: string; children?: ReactNode }) {
  return (
    <div className={`tile ${tone}`}>
      <span className="tile-icon">{icon}</span>
      <div>
        <small>{label}</small>
        <b>{value}</b>
        <a href={href} {...ext}>{src}</a>
        {children}
      </div>
    </div>
  );
}

function rainValue(g: Grounding): [string, "ok" | "warn" | "na"] {
  if (g.rain.status !== "ok") return ["Unavailable", "na"];
  return [`${pct(g.rain.probability)} of days rainy`, g.rain.probability >= 0.3 ? "warn" : "ok"];
}

function holidayValue(g: Grounding): [string, "ok" | "warn" | "na"] {
  if (!g.holidays.covered) return ["Not covered (2027 only)", "na"];
  const c = g.holidays.clashes[0];
  return c ? [c.holiday.name, "warn"] : ["No clash", "ok"];
}

/** Real-world facts the plan was checked against, each with its source. */
export function FactsPanel({ g, planned }: { g: Grounding; planned: EventInput }) {
  const [rain, rainTone] = rainValue(g);
  const [hol, holTone] = holidayValue(g);
  const foodTone = g.foodPerGuestCeiling < g.medianPerPlate * 0.7 ? "warn" : "ok";
  const risky = planned.venue === "outdoor" && rainTone === "warn";
  return (
    <div className="tiles" aria-label="Real-world facts used">
      <Tile icon={Icon.rain} label={`Rain · 10 yrs · ${planned.venue}`} value={rain} tone={rainTone} href={g.sources[2]?.url} src="Open-Meteo">
        {risky && (
          <details><summary>Why it matters</summary>
            <ul>{RAIN_INCIDENTS.map((r) => <li key={r.url}><a href={r.url} {...ext}>{r.label}</a></li>)}</ul>
          </details>
        )}
      </Tile>
      <Tile icon={Icon.calendar} label="Gazetted holiday ±1 day" value={hol} tone={holTone} href={g.sources[1]?.url} src="DoPT list" />
      <Tile icon={Icon.exam} label="CBSE board exams" value={g.exams.length ? (g.exams.length > 1 ? "Class 10 & 12" : "Class 12") : "No clash"} tone={g.exams.length ? "warn" : "ok"} href={g.sources[3]?.url} src="2027 date sheet" />
      <Tile icon={Icon.plate} label={`${g.cityName} median plate`} value={`${formatINR(g.medianPerPlate)} · you ${formatINR(g.foodPerGuestCeiling)}/guest`} tone={foodTone} href={g.sources[0]?.url} src="VenueLook" />
    </div>
  );
}

/** What-if date finder: code-scored nearby dates with one-click re-plan. */
export function WhatIf({ g, planned, busy, onReplan }: { g: Grounding; planned: EventInput; busy: boolean; onReplan: (next: EventInput) => void }) {
  if (!g.alternatives.length) return null;
  const firstHoliday = g.holidays.covered ? g.holidays.clashes[0]?.holiday.name : undefined;
  return (
    <div className="whatif">
      <h3>What if you moved the date? <small>±2 weeks · same real data · computed by code</small></h3>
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

type Tab = "agents" | "budget" | "schedule" | "checklist";
interface TablesProps { plan: Plan; planned: EventInput; title: string; tab: Tab; setTab: (t: Tab) => void; editAmount: (i: number, v: number) => void; agents: ReactNode }
const TAB_LABEL: Record<Tab, string> = { agents: "Agent room", budget: "Budget", schedule: "Schedule", checklist: "Checklist" };

function BudgetTable({ plan, planned, editAmount }: Pick<TablesProps, "plan" | "planned" | "editAmount">) {
  return (
    <div role="tabpanel" id="panel-budget" aria-labelledby="tab-budget">
      <BudgetBar budget={plan.budget} />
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
      <ol className="timeline">
        {plan.schedule.map((s, i) => <li key={i}><time>{s.start}–{s.end}</time><span>{s.activity}</span></li>)}
      </ol>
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
export function PlanTables({ plan, planned, title, tab, setTab, editAmount, agents }: TablesProps) {
  return (
    <>
      <div role="tablist" aria-label="Plan sections" className="tabs">
        {(["agents", "budget", "schedule", "checklist"] as const).map((t) => (
          <button key={t} role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls={`panel-${t}`} onClick={() => setTab(t)}>{TAB_LABEL[t]}</button>
        ))}
      </div>
      {tab === "agents" && <div role="tabpanel" id="panel-agents" aria-labelledby="tab-agents">{agents}</div>}
      {tab === "budget" && <BudgetTable plan={plan} planned={planned} editAmount={editAmount} />}
      {tab === "schedule" && <ScheduleTable plan={plan} />}
      {tab === "checklist" && <ChecklistTable plan={plan} title={title} />}
    </>
  );
}
