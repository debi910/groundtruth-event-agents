"use client";

import { useMemo, useRef, useState } from "react";
import { CITIES } from "../lib/data/cities";
import { formatINR } from "../lib/money";
import { prettyDate } from "../lib/dates";
import { EVENT_LABELS, EVENT_TYPES, type EventInput } from "../lib/schema";
import { runRules, scoreIssues, type Issue, type Plan } from "../lib/rules";
import { SAMPLES } from "../lib/samples";
import { RAIN_INCIDENTS } from "../lib/data/incidents";
import { googleCalendarLink, googleMapsVenueLink, toICS } from "../lib/export";
import type { Grounding } from "../lib/grounding";
import type { PlanResult } from "../lib/agents";

interface ApiOut {
  grounding: Grounding;
  result: PlanResult;
  cached: boolean;
}

const DEFAULT: EventInput = SAMPLES[0]!.input;

function IssueList({ issues, empty }: { issues: Issue[]; empty: string }) {
  if (!issues.length) return <p className="ok">✓ {empty}</p>;
  return (
    <ul className="issues">
      {issues.map((i, n) => (
        <li key={n} className={i.severity}>
          <span className="tag">{i.route === "human" ? "Needs you" : i.severity === "error" ? "Error" : "Warning"}</span> {i.message}
          {i.source && (
            <>
              {" "}
              <a href={i.source} target="_blank" rel="noopener noreferrer">source</a>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function Planner() {
  const [input, setInput] = useState<EventInput>(DEFAULT);
  const [data, setData] = useState<ApiOut | null>(null);
  // The inputs the current plan was made for; form edits after planning don't silently change the checks.
  const [planned, setPlanned] = useState<EventInput>(DEFAULT);
  const [baseline, setBaseline] = useState<PlanResult | null>(null);
  const [edited, setEdited] = useState<Plan | null>(null);
  const [busy, setBusy] = useState<"" | "trio" | "single">("");
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"budget" | "schedule" | "checklist">("budget");
  const resultsRef = useRef<HTMLHeadingElement>(null);

  const plan = edited ?? data?.result.plan ?? null;
  // Live re-check of the user's edits: same deterministic rules, no AI call.
  const liveIssues = useMemo(() => (plan && data ? runRules(plan, planned, data.grounding) : []), [plan, data, planned]);
  const score = scoreIssues(liveIssues);

  async function call(mode: "trio" | "single", body: EventInput) {
    const res = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: body, mode }) });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
    return j as ApiOut;
  }

  async function submit(body: EventInput) {
    setBusy("trio");
    setError("");
    setBaseline(null);
    setEdited(null);
    try {
      const out = await call("trio", body);
      setPlanned(body);
      setData(out);
      setTimeout(() => resultsRef.current?.focus(), 50);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy("");
    }
  }

  async function compare() {
    setBusy("single");
    setError("");
    try {
      const out = await call("single", planned);
      setBaseline(out.result);
    } catch (e) {
      setError(`Baseline failed: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setBusy("");
    }
  }

  function editAmount(idx: number, amount: number) {
    if (!plan) return;
    const budget = plan.budget.map((b, i) => (i === idx ? { ...b, amount: Math.max(0, Math.round(amount) || 0) } : b));
    const total = planned.budget;
    const budgetPercents = budget.map((b) => ({ category: b.category, percent: (b.amount / total) * 100 }));
    setEdited({ ...plan, budget: budget.map((b, i) => ({ ...b, percent: Math.round((budgetPercents[i]!.percent) * 10) / 10 })), budgetPercents });
  }

  function download(name: string, text: string, type: string) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  const set = <K extends keyof EventInput>(k: K, v: EventInput[K]) => setInput((p) => ({ ...p, [k]: v }));
  const g = data?.grounding;
  const r = data?.result;
  const title = `${EVENT_LABELS[planned.eventType]} in ${CITIES.find((c) => c.id === planned.city)?.name}`;

  return (
    <>
      <section className="card" aria-labelledby="form-h">
        <h2 id="form-h">Plan an event</h2>
        <div className="samples" role="group" aria-label="Try a sample">
          <span className="muted">Try a sample:</span>
          {SAMPLES.map((s) => (
            <button key={s.id} type="button" className="chip" title={s.why} disabled={!!busy} onClick={() => { setInput(s.input); submit(s.input); }}>
              {s.label}
            </button>
          ))}
        </div>
        <p id="form-hint" className="muted">Budget in rupees for the whole event. Rain, holidays and food prices are looked up for the city and date you pick.</p>
        <form onSubmit={(e) => { e.preventDefault(); submit(input); }} className="grid" aria-describedby="form-hint">
          <label>Event type
            <select value={input.eventType} onChange={(e) => set("eventType", e.target.value as EventInput["eventType"])}>
              {EVENT_TYPES.map((t) => <option key={t} value={t}>{EVENT_LABELS[t]}</option>)}
            </select>
          </label>
          <label>Date
            <input type="date" required value={input.date} onChange={(e) => set("date", e.target.value)} />
          </label>
          <label>Budget (₹)
            <input type="number" required min={5000} step={1000} value={input.budget} onChange={(e) => set("budget", Number(e.target.value))} />
          </label>
          <label>Guests
            <input type="number" required min={2} max={5000} value={input.guests} onChange={(e) => set("guests", Number(e.target.value))} />
          </label>
          <label>City
            <select value={input.city} onChange={(e) => set("city", e.target.value)}>
              {CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <fieldset><legend>Venue</legend>
            {(["indoor", "outdoor"] as const).map((v) => (
              <label key={v} className="inline"><input type="radio" name="venue" checked={input.venue === v} onChange={() => set("venue", v)} /> {v}</label>
            ))}
          </fieldset>
          <fieldset><legend>Food</legend>
            {(["veg", "nonveg"] as const).map((v) => (
              <label key={v} className="inline"><input type="radio" name="food" checked={input.food === v} onChange={() => set("food", v)} /> {v === "veg" ? "Veg" : "Non-veg"}</label>
            ))}
          </fieldset>
          <label className="wide">Notes (optional)
            <input type="text" maxLength={300} value={input.notes} onChange={(e) => set("notes", e.target.value)} placeholder="e.g. mehendi the day before" />
          </label>
          <button type="submit" className="primary" disabled={!!busy}>{busy === "trio" ? "Agents working…" : "Plan with 3 agents"}</button>
        </form>
        <p role="status" aria-live="polite" className="status">{busy === "trio" ? "Mastermind, Workhorse and Devil's Advocate are working. This takes 10–30 seconds." : ""}</p>
        {error && <p role="alert" className="err">{error}</p>}
      </section>

      {g && r && plan && (
        <section className="card" aria-labelledby="res-h">
          <h2 id="res-h" tabIndex={-1} ref={resultsRef}>{title} · {prettyDate(planned.date)}</h2>
          {JSON.stringify(planned) !== JSON.stringify(input) && <p className="warnbox" role="status">You changed the form. Click &quot;Plan with 3 agents&quot; to re-plan; checks below still use the inputs this plan was made for.</p>}
          {r.provider === "rule-based-backup" && <p className="warnbox" role="alert">AI was unavailable, so this is a labelled rule-based backup plan. It is still checked by the Devil&apos;s Advocate.</p>}
          <p>{r.summary}</p>

          <div className="facts" aria-label="Real-world facts used">
            <div><b>Rain on this date</b>
              {g.rain.status === "ok" ? <span>{Math.round(g.rain.probability * 100)}% of days ({g.rain.rainyDays}/{g.rain.sampleDays}, {g.rain.years}){g.rain.forecastProbability !== undefined && ` · forecast ${Math.round(g.rain.forecastProbability * 100)}%`}</span> : <span>Not available ({g.rain.reason})</span>}
              <a href={g.sources[2]?.url} target="_blank" rel="noopener noreferrer">Open-Meteo</a>
              {planned.venue === "outdoor" && g.rain.status === "ok" && g.rain.probability >= 0.3 && (
                <details><summary>Why it matters</summary>
                  <ul>{RAIN_INCIDENTS.map((r) => <li key={r.url}><a href={r.url} target="_blank" rel="noopener noreferrer">{r.label}</a></li>)}</ul>
                </details>
              )}</div>
            <div><b>Holidays ±1 day</b>
              <span>{!g.holidays.covered ? "Not covered (2027 list only)" : g.holidays.clashes.length ? g.holidays.clashes.map((c) => `${c.holiday.name} (${c.holiday.date})`).join(", ") : "None"}</span>
              <a href={g.sources[1]?.url} target="_blank" rel="noopener noreferrer">DoPT list</a></div>
            <div><b>CBSE board exams</b>
              <span>{g.exams.length ? g.exams.join(", ") : "No clash"}</span>
              <a href={g.sources[3]?.url} target="_blank" rel="noopener noreferrer">2027 date sheet</a></div>
            <div><b>{g.cityName} median plate</b><span>{formatINR(g.medianPerPlate)} · your budget/guest {formatINR(g.foodPerGuestCeiling)}</span>
              <a href={g.sources[0]?.url} target="_blank" rel="noopener noreferrer">VenueLook</a></div>
            <div><b>Readiness</b><span className="big">{score.readiness}/100</span><span className="muted">{g.daysUntil} days to go</span></div>
          </div>

          {g.alternatives.length > 0 && (
            <div className="whatif">
              <h3>What if you moved the date? (±2 weeks, same real data, computed by code)</h3>
              <table>
                <thead><tr><th scope="col">Date</th><th scope="col">Rain (10-yr)</th><th scope="col">Holiday</th><th scope="col">Board exams</th><th scope="col"><span className="sr">Action</span></th></tr></thead>
                <tbody>
                  <tr className="current"><td>{planned.date} (yours)</td><td>{g.rain.status === "ok" ? `${Math.round(g.rain.probability * 100)}%` : "n/a"}</td><td>{g.holidays.covered && g.holidays.clashes.length ? g.holidays.clashes[0]!.holiday.name : "—"}</td><td>{g.exams.length ? "Yes" : "—"}</td><td /></tr>
                  {g.alternatives.map((a) => (
                    <tr key={a.date}>
                      <td>{a.date}</td><td>{a.rain === null ? "n/a" : `${Math.round(a.rain * 100)}%`}</td><td>{a.holiday ?? "—"}</td><td>{a.exams.length ? "Yes" : "—"}</td>
                      <td><button type="button" disabled={!!busy} onClick={() => { const next = { ...planned, date: a.date }; setInput(next); submit(next); }}>Re-plan for {a.date}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3>Agent room</h3>
          <ol className="trace" aria-live="polite">
            {r.trace.map((t, i) => (
              <li key={i} data-agent={t.agent}>
                <span className="who">{t.agent}</span> {t.action}
                {t.issues && t.issues.length > 0 && <IssueList issues={t.issues} empty="" />}
              </li>
            ))}
          </ol>
          <p className="muted">{r.llmCalls} model calls · {r.rounds} send-back round(s) · {r.provider}{data.cached ? " · cached" : ""}</p>

          <div className="cols">
            <div>
              <h3>First draft</h3>
              <IssueList issues={r.firstDraftIssues} empty="No problems in the first draft" />
            </div>
            <div>
              <h3>Now {edited && <small>(re-checked after your edit)</small>}</h3>
              <IssueList issues={liveIssues} empty="All checks pass" />
            </div>
          </div>
          {r.advisories.length > 0 && (
            <>
              <h3>Devil&apos;s Advocate: common-sense notes (advice only)</h3>
              <ul>{r.advisories.map((a, i) => <li key={i}>[{a.section}] {a.message}</li>)}</ul>
            </>
          )}

          <div role="tablist" aria-label="Plan sections" className="tabs">
            {(["budget", "schedule", "checklist"] as const).map((t) => (
              <button key={t} role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls={`panel-${t}`} onClick={() => setTab(t)}>{t[0]!.toUpperCase() + t.slice(1)}</button>
            ))}
          </div>

          {tab === "budget" && (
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
          )}
          {tab === "schedule" && (
            <div role="tabpanel" id="panel-schedule" aria-labelledby="tab-schedule">
              <table>
                <thead><tr><th scope="col">Start</th><th scope="col">End</th><th scope="col">Activity</th></tr></thead>
                <tbody>{plan.schedule.map((s, i) => <tr key={i}><td>{s.start}</td><td>{s.end}</td><td>{s.activity}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          {tab === "checklist" && (
            <div role="tabpanel" id="panel-checklist" aria-labelledby="tab-checklist">
              <table>
                <thead><tr><th scope="col">Due</th><th scope="col">Task</th><th scope="col">Calendar</th></tr></thead>
                <tbody>
                  {plan.checklist.map((c, i) => (
                    <tr key={i}><td><time dateTime={c.due}>{prettyDate(c.due)}</time></td><td>{c.task}</td>
                      <td><a href={googleCalendarLink(`${title}: ${c.task}`, c.due)} target="_blank" rel="noopener noreferrer" aria-label={`Add "${c.task}" to Google Calendar`}>Add</a></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="actions">
            <button type="button" onClick={() => download("event-plan.ics", toICS(plan, title), "text/calendar")}>Download checklist (.ics)</button>
            <button type="button" onClick={() => download("event-plan.json", JSON.stringify({ input: planned, grounding: g, plan, issues: liveIssues }, null, 2), "application/json")}>Download JSON</button>
            <a className="btn" href={googleMapsVenueLink(g.cityName, planned.venue, EVENT_LABELS[planned.eventType])} target="_blank" rel="noopener noreferrer">Find venues on Google Maps</a>
            <button type="button" onClick={compare} disabled={!!busy}>{busy === "single" ? "Running baseline…" : "Compare with a single prompt"}</button>
          </div>
          {baseline && (
            <div className="compare" aria-live="polite">
              <h3>Same facts, one prompt, no Devil&apos;s Advocate</h3>
              <p><b>{scoreIssues(baseline.issues).errors}</b> errors vs <b>{scoreIssues(r.issues).errors}</b> for the trio.</p>
              <IssueList issues={baseline.issues} empty="Baseline passed all checks this time" />
            </div>
          )}
        </section>
      )}
    </>
  );
}
