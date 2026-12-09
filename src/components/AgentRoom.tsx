"use client";

import type { PlanResult } from "../lib/agents";
import { scoreIssues, type Issue } from "../lib/rules";

/** A list of Devil's Advocate findings with severity, routing and source link. */
export function IssueList({ issues, empty }: { issues: Issue[]; empty: string }) {
  if (!issues.length) return empty ? <p className="ok">✓ {empty}</p> : null;
  return (
    <ul className="issues">
      {issues.map((i, n) => (
        <li key={n} className={i.severity}>
          <span className="tag">{i.route === "human" ? "Needs you" : i.severity === "error" ? "Error" : "Warning"}</span> {i.message}
          {i.source && <> <a href={i.source} target="_blank" rel="noopener noreferrer">source</a></>}
        </li>
      ))}
    </ul>
  );
}

/** Live trace of Mastermind → Workhorse → Devil's Advocate, plus first draft vs now. */
export function AgentRoom({ r, cached, edited, liveIssues }: { r: PlanResult; cached: boolean; edited: boolean; liveIssues: Issue[] }) {
  return (
    <>
      <h3>Agent room</h3>
      <ol className="trace" aria-live="polite">
        {r.trace.map((t, i) => (
          <li key={i} data-agent={t.agent}>
            <span className="who">{t.agent}</span> {t.action}
            {t.issues && <IssueList issues={t.issues} empty="" />}
          </li>
        ))}
      </ol>
      <p className="muted">{r.llmCalls} model calls · {r.rounds} send-back round(s) · {r.provider}{cached ? " · cached" : ""}</p>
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
    </>
  );
}

/** Side-by-side: the same facts in one prompt, scored by the same rules. */
export function Compare({ baseline, trio }: { baseline: PlanResult; trio: PlanResult }) {
  return (
    <div className="compare" aria-live="polite">
      <h3>Same facts, one prompt, no Devil&apos;s Advocate</h3>
      <p><b>{scoreIssues(baseline.issues).errors}</b> errors vs <b>{scoreIssues(trio.issues).errors}</b> for the trio.</p>
      <IssueList issues={baseline.issues} empty="Baseline passed all checks this time" />
    </div>
  );
}
