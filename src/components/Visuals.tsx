import type { BudgetLine } from "../lib/money";
import { formatINR } from "../lib/money";

/** Minimal inline icons (stroke-based, inherit currentColor). */
const P = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const Icon = {
  mastermind: <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /><path d="M3 12h2M19 12h2M12 3v2M12 19v2" /></svg>,
  workhorse: <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 9h8M8 13h8M8 17h5" /></svg>,
  advocate: <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" /><path d="M8.5 12l2.5 2.5 4.5-5" /></svg>,
  rain: <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M7 15a4 4 0 1 1 .9-7.9A5 5 0 0 1 17.5 8 3.5 3.5 0 0 1 17 15z" /><path d="M8 18l-1 2M12 18l-1 2M16 18l-1 2" /></svg>,
  calendar: <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>,
  exam: <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11v5c3 2 9 2 12 0v-5" /></svg>,
  plate: <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /></svg>,
};

const AGENTS = [
  { key: "mastermind", name: "Mastermind", job: "Breaks down & assigns" },
  { key: "workhorse", name: "Workhorse", job: "Completes each step" },
  { key: "advocate", name: "Devil's Advocate", job: "Checks against reality, sends back" },
] as const;

/** The three-agent pipeline. While `running`, nodes pulse in sequence. */
export function Pipeline({ running = false }: { running?: boolean }) {
  return (
    <div className={`pipeline${running ? " running" : ""}`} aria-hidden="true">
      {AGENTS.map((a, i) => (
        <div key={a.key} className={`node n${i}`}>
          <span className="node-icon">{Icon[a.key]}</span>
          <b>{a.name}</b>
          <small>{a.job}</small>
        </div>
      ))}
      <svg className="loop" viewBox="0 0 300 40" preserveAspectRatio="none"><path d="M250 6 C 250 36, 150 36, 150 8" /></svg>
      <span className="loop-label">sends mistakes back</span>
    </div>
  );
}

/** Circular readiness gauge, value 0–100. */
export function Ring({ value }: { value: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const tone = value >= 85 ? "good" : value >= 60 ? "mid" : "bad";
  return (
    <div className={`ring ${tone}`} role="img" aria-label={`Readiness ${value} out of 100`}>
      <svg viewBox="0 0 80 80">
        <circle cx="40" cy="40" r={r} className="track" />
        <circle cx="40" cy="40" r={r} className="val" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <span><b>{value}</b><small>ready</small></span>
    </div>
  );
}

const COLORS = ["#4f46e5", "#e8890c", "#0f9d6e", "#db2777", "#0891b2", "#a16207", "#7c3aed", "#64748b", "#dc2626", "#15803d", "#9333ea", "#0369a1"];

/** Stacked bar of the budget split with a compact legend. */
export function BudgetBar({ budget }: { budget: BudgetLine[] }) {
  const total = budget.reduce((s, b) => s + b.amount, 0) || 1;
  return (
    <figure className="bbar">
      <div className="bar" role="img" aria-label={budget.map((b) => `${b.category} ${formatINR(b.amount)}`).join(", ")}>
        {budget.map((b, i) => <span key={i} style={{ width: `${(b.amount / total) * 100}%`, background: COLORS[i % COLORS.length] }} title={`${b.category}: ${formatINR(b.amount)}`} />)}
      </div>
      <figcaption>
        {budget.map((b, i) => <span key={i}><i style={{ background: COLORS[i % COLORS.length] }} />{b.category} <b>{Math.round((b.amount / total) * 100)}%</b></span>)}
      </figcaption>
    </figure>
  );
}

/** Horizontal bars for the benchmark (lower is better). */
export function BenchBars({ rows }: { rows: { label: string; value: number; ours?: boolean }[] }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="bench">
      {rows.map((r) => (
        <div key={r.label} className={r.ours ? "ours" : ""}>
          <span>{r.label}</span>
          <div><i style={{ width: `${Math.max(3, (r.value / max) * 100)}%` }} /></div>
          <b>{r.value}</b>
        </div>
      ))}
    </div>
  );
}
