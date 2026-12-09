"use client";

import { useMemo, useRef, useState } from "react";
import { CITIES } from "../lib/data/cities";
import { prettyDate } from "../lib/dates";
import { EVENT_LABELS, EVENT_TYPES, type EventInput } from "../lib/schema";
import { runRules, scoreIssues, type Plan } from "../lib/rules";
import { SAMPLES } from "../lib/samples";
import { FactsPanel, PlanTables, WhatIf } from "./ResultParts";
import { AgentRoom, Compare } from "./AgentRoom";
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
          <button type="submit" className="primary" disabled={!!busy}>{LABELS.submit[busy === "trio" ? 1 : 0]}</button>
        </form>
        <p role="status" aria-live="polite" className="status">{LABELS.status[busy === "trio" ? 1 : 0]}</p>
        {error && <p role="alert" className="err">{error}</p>}
      </section>

      {g && r && plan && (
        <section className="card" aria-labelledby="res-h">
          <h2 id="res-h" tabIndex={-1} ref={resultsRef}>{title} · {prettyDate(planned.date)}</h2>
          <Notices formChanged={JSON.stringify(planned) !== JSON.stringify(input)} backup={r.provider === "rule-based-backup"} />
          <p>{r.summary}</p>

          <FactsPanel g={g} planned={planned} readiness={score.readiness} />

          <WhatIf g={g} planned={planned} busy={!!busy} onReplan={(next) => { setInput(next); submit(next); }} />

          <AgentRoom r={r} cached={data.cached} edited={!!edited} liveIssues={liveIssues} />

          <PlanTables plan={plan} planned={planned} title={title} tab={tab} setTab={setTab} editAmount={editAmount} />

          <div className="actions">
            <button type="button" onClick={() => download("event-plan.ics", toICS(plan, title), "text/calendar")}>Download checklist (.ics)</button>
            <button type="button" onClick={() => download("event-plan.json", JSON.stringify({ input: planned, grounding: g, plan, issues: liveIssues }, null, 2), "application/json")}>Download JSON</button>
            <a className="btn" href={googleMapsVenueLink(g.cityName, planned.venue, EVENT_LABELS[planned.eventType])} target="_blank" rel="noopener noreferrer">Find venues on Google Maps</a>
            <button type="button" onClick={compare} disabled={!!busy}>{LABELS.compare[busy === "single" ? 1 : 0]}</button>
          </div>
          {baseline && <Compare baseline={baseline} trio={r} />}
        </section>
      )}
    </>
  );
}
