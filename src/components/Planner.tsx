"use client";

import { useMemo, useRef, useState, type RefObject } from "react";
import { CITIES } from "../lib/data/cities";
import { prettyDate } from "../lib/dates";
import { EVENT_LABELS, EVENT_TYPES, type EventInput } from "../lib/schema";
import { runRules, scoreIssues, type Issue, type Plan } from "../lib/rules";
import { SAMPLES } from "../lib/samples";
import { FactsPanel, PlanTables, WhatIf } from "./ResultParts";
import { AgentRoom, Compare } from "./AgentRoom";
import { Icon, Pipeline, Ring } from "./Visuals";
import { googleMapsVenueLink, toICS } from "../lib/export";
import type { Grounding } from "../lib/grounding";
import type { PlanResult } from "../lib/agents";

interface ApiOut {
  grounding: Grounding;
  result: PlanResult;
  cached: boolean;
}

const DEFAULT: EventInput = SAMPLES[0]!.input;

const LABELS = {
  submit: ["Plan with 3 agents", "Agents working…"],
  status: ["", "Mastermind, Workhorse and Devil's Advocate are working. This takes 10–30 seconds."],
  compare: ["Compare with a single prompt", "Running baseline…"],
} as const;

function Notices({ formChanged, backup }: { formChanged: boolean; backup: boolean }) {
  return (
    <>
      {formChanged && <p className="warnbox" role="status">You changed the form. Click &quot;Plan with 3 agents&quot; to re-plan; checks below still use the inputs this plan was made for.</p>}
      {backup && <p className="warnbox" role="alert">AI was unavailable, so this is a labelled rule-based backup plan. It is still checked by the Devil&apos;s Advocate.</p>}
    </>
  );
}

type Setter = <K extends keyof EventInput>(k: K, v: EventInput[K]) => void;

/** The "plan your own event" form (collapsed by default so samples lead). */
function EventForm({ input, set, busy, onSubmit, label }: { input: EventInput; set: Setter; busy: boolean; onSubmit: () => void; label: string }) {
  return (
    <details className="own">
      <summary>Or plan your own event</summary>
      <p id="form-hint" className="muted">Budget is for the whole event, in rupees. Rain, holidays, exams and food prices are looked up for the city and date.</p>
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="grid" aria-describedby="form-hint">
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
        <fieldset className="seg"><legend>Venue</legend>
          {(["indoor", "outdoor"] as const).map((v) => (
            <label key={v}><input type="radio" name="venue" checked={input.venue === v} onChange={() => set("venue", v)} /><span>{v === "indoor" ? "Indoor" : "Outdoor"}</span></label>
          ))}
        </fieldset>
        <fieldset className="seg"><legend>Food</legend>
          {(["veg", "nonveg"] as const).map((v) => (
            <label key={v}><input type="radio" name="food" checked={input.food === v} onChange={() => set("food", v)} /><span>{v === "veg" ? "Veg" : "Non-veg"}</span></label>
          ))}
        </fieldset>
        <label className="wide">Notes (optional)
          <input type="text" maxLength={300} value={input.notes} onChange={(e) => set("notes", e.target.value)} placeholder="e.g. mehendi the day before" />
        </label>
        <button type="submit" className="primary" disabled={busy}>{label}</button>
      </form>
    </details>
  );
}

interface VerdictProps { readiness: number; title: string; date: string; summary: string; caught: number; rounds: number; needsYou: number; headingRef: RefObject<HTMLHeadingElement | null> }

/** Result header: readiness gauge, title and the three numbers that matter. */
function Verdict({ readiness, title, date, summary, caught, rounds, needsYou, headingRef }: VerdictProps) {
  return (
    <div className="verdict">
      <Ring value={readiness} />
      <div>
        <h2 id="res-h" tabIndex={-1} ref={headingRef}>{title} <span className="date">{prettyDate(date)}</span></h2>
        <p className="summary">{summary}</p>
        <div className="counters">
          <span><b>{caught}</b> mistakes caught</span>
          <span><b>{rounds}</b> send-back{rounds === 1 ? "" : "s"}</span>
          <span className={needsYou ? "warn" : ""}><b>{needsYou}</b> need{needsYou === 1 ? "s" : ""} you</span>
        </div>
      </div>
    </div>
  );
}

const eventTitle = (i: EventInput) => `${EVENT_LABELS[i.eventType]} in ${CITIES.find((c) => c.id === i.city)?.name ?? i.city}`;
const countFixable = (r: PlanResult | undefined) => (r ? r.firstDraftIssues.filter((i) => i.route === "fixable").length : 0);

const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

async function callApi(mode: "trio" | "single", body: EventInput): Promise<ApiOut> {
  const res = await fetch("/api/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ input: body, mode }) });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error ?? `HTTP ${res.status}`);
  return j as ApiOut;
}

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

interface ActionsProps { plan: Plan; planned: EventInput; g: Grounding; title: string; issues: Issue[]; busy: string; onCompare: () => void }

/** Exports, Google Maps, and the single-prompt comparison. */
function Actions({ plan, planned, g, title, issues, busy, onCompare }: ActionsProps) {
  return (
    <div className="actions">
      <button type="button" onClick={() => download("event-plan.ics", toICS(plan, title), "text/calendar")}>Download .ics</button>
      <button type="button" onClick={() => download("event-plan.json", JSON.stringify({ input: planned, grounding: g, plan, issues }, null, 2), "application/json")}>JSON</button>
      <a className="btn" href={googleMapsVenueLink(g.cityName, planned.venue, EVENT_LABELS[planned.eventType])} target="_blank" rel="noopener noreferrer">Venues on Google Maps</a>
      <button type="button" className="ghost-strong" onClick={onCompare} disabled={!!busy}>{LABELS.compare[busy === "single" ? 1 : 0]}</button>
    </div>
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
  const [tab, setTab] = useState<"agents" | "budget" | "schedule" | "checklist">("agents");
  const resultsRef = useRef<HTMLHeadingElement>(null);

  const plan = edited ?? data?.result.plan ?? null;
  // Live re-check of the user's edits: same deterministic rules, no AI call.
  const liveIssues = useMemo(() => (plan && data ? runRules(plan, planned, data.grounding) : []), [plan, data, planned]);
  const score = scoreIssues(liveIssues);

  async function submit(body: EventInput) {
    setBusy("trio");
    setError("");
    setBaseline(null);
    setEdited(null);
    try {
      const out = await callApi("trio", body);
      setPlanned(body);
      setData(out);
      setTimeout(() => { resultsRef.current?.focus({ preventScroll: true }); resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, 50);
    } catch (e) {
      setError(errMsg(e, "Something went wrong."));
    } finally {
      setBusy("");
    }
  }

  async function compare() {
    setBusy("single");
    setError("");
    try {
      const out = await callApi("single", planned);
      setBaseline(out.result);
    } catch (e) {
      setError(`Baseline failed: ${errMsg(e, "error")}`);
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


  const set: Setter = (k, v) => setInput((p) => ({ ...p, [k]: v }));
  const g = data?.grounding;
  const r = data?.result;
  const title = eventTitle(planned);

  const caught = countFixable(r);
  const working = busy === "trio" ? 1 : 0;
  const needsYou = liveIssues.filter((i) => i.route === "human").length;

  return (
    <>
      <section className="card start" aria-labelledby="form-h">
        <h2 id="form-h">Try it in one click</h2>
        <div className="sample-cards" role="group" aria-label="Sample events">
          {SAMPLES.map((s) => (
            <button key={s.id} type="button" className="sample" disabled={!!busy} onClick={() => { setInput(s.input); submit(s.input); }}>
              <span className="sample-icon">{Icon[s.icon]}</span>
              <b>{s.label}</b>
              <small>{s.why}</small>
            </button>
          ))}
        </div>
        <EventForm input={input} set={set} busy={!!busy} onSubmit={() => submit(input)} label={LABELS.submit[working]} />
        <p role="status" aria-live="polite" className="sr">{LABELS.status[working]}</p>
        {error && <p role="alert" className="err">{error}</p>}
      </section>

      {working === 1 && (
        <section className="card working" aria-hidden="true">
          <Pipeline running />
          <p className="muted center">Agents are planning and checking against real data… 10–30 s</p>
        </section>
      )}

      {g && r && plan && !working && (
        <section className="card result" aria-labelledby="res-h">
          <Verdict readiness={score.readiness} title={title} date={planned.date} summary={r.summary} caught={caught} rounds={r.rounds} needsYou={needsYou} headingRef={resultsRef} />
          <Notices formChanged={JSON.stringify(planned) !== JSON.stringify(input)} backup={r.provider === "rule-based-backup"} />

          <FactsPanel g={g} planned={planned} />

          <WhatIf g={g} planned={planned} busy={!!busy} onReplan={(next) => { setInput(next); submit(next); }} />

          <PlanTables plan={plan} planned={planned} title={title} tab={tab} setTab={setTab} editAmount={editAmount}
            agents={<AgentRoom r={r} cached={data.cached} edited={!!edited} liveIssues={liveIssues} />} />

          <Actions plan={plan} planned={planned} g={g} title={title} issues={liveIssues} busy={busy} onCompare={compare} />
          {baseline && <Compare baseline={baseline} trio={r} />}
        </section>
      )}
    </>
  );
}
