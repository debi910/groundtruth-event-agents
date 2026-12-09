import bench from "../../results/benchmark.json";
import { BenchBars } from "./Visuals";

interface Bench {
  status: string;
  n?: number;
  ranAt?: string;
  plain?: { errorsPerPlan: number; plansWithErrors: number; byRule: Record<string, number> };
  single?: { errorsPerPlan: number; plansWithErrors: number; byRule: Record<string, number> };
  trio?: { errorsPerPlan: number; plansWithErrors: number; byRule: Record<string, number>; avgCalls: number };
  note?: string;
  avoidableErrors?: { plain: number; single: number; trio: number };
  impossibleBudgetEvents?: number;
  excludedReason?: string;
}

export default function JudgesPanel() {
  const b = bench as Bench;
  return (
    <section className="card judges" aria-labelledby="judges-h">
      <h2 id="judges-h">Does it actually work? <small>Benchmark on 25 held-out events</small></h2>
      {b.avoidableErrors && (
        <BenchBars rows={[
          { label: "Plain AI prompt", value: b.avoidableErrors.plain },
          { label: "AI + our real-world facts", value: b.avoidableErrors.single },
          { label: "GroundTruth (3 agents)", value: b.avoidableErrors.trio, ours: true },
        ]} />
      )}
      <p className="muted">Avoidable mistakes caught by the same coded checks · same model (Gemini 3.5 Flash-Lite) · lower is better.</p>
      <details>
      <summary>Full numbers, method and requirement coverage</summary>
      <h3>Benchmark: plain AI vs our trio (same model, same coded checks)</h3>
      {b.status === "ok" && b.plain && b.single && b.trio ? (
        <table>
          <caption className="sr">Errors per plan from code checks</caption>
          <thead>
            <tr><th scope="col">Method</th><th scope="col">Avoidable errors (all {b.n} plans)</th><th scope="col">Errors per plan</th><th scope="col">Plans with ≥1 error</th></tr>
          </thead>
          <tbody>
            <tr><th scope="row">Plain single prompt (typical entry)</th><td>{b.avoidableErrors?.plain}</td><td>{b.plain.errorsPerPlan}</td><td>{b.plain.plansWithErrors}/{b.n}</td></tr>
            <tr><th scope="row">Single prompt + our real-world facts</th><td>{b.avoidableErrors?.single}</td><td>{b.single.errorsPerPlan}</td><td>{b.single.plansWithErrors}/{b.n}</td></tr>
            <tr><th scope="row">GroundTruth trio</th><td><b>{b.avoidableErrors?.trio}</b></td><td>{b.trio.errorsPerPlan}</td><td>{b.trio.plansWithErrors}/{b.n}</td></tr>
          </tbody>
        </table>
      ) : (
        <p>{b.note ?? "Benchmark not run yet."}</p>
      )}
      {b.impossibleBudgetEvents !== undefined && <p className="muted">{b.impossibleBudgetEvents} events have a budget per guest below the city food floor: no split can fix that, so every method gets one unavoidable error there and GroundTruth hands it to the user as &quot;Needs you&quot;. {b.excludedReason}</p>}
      {b.ranAt && <p className="muted">Run {b.ranAt} on {b.n} held-out events. Script: scripts/eval.mjs · raw output: results/benchmark.json</p>}
      <table>
        <caption className="sr">Requirement coverage</caption>
        <thead><tr><th scope="col">Brief requirement</th><th scope="col">Where</th></tr></thead>
        <tbody>
          <tr><td>Inputs: event type, date, budget, guests</td><td>Form · src/lib/schema.ts (Zod)</td></tr>
          <tr><td>Mastermind breaks down and assigns</td><td>src/lib/agents.ts · MASTERMIND prompt</td></tr>
          <tr><td>Workhorse completes each step</td><td>src/lib/agents.ts · WORKHORSE prompt</td></tr>
          <tr><td>Devil&apos;s Advocate checks and sends back</td><td>src/lib/rules.ts (12 coded checks) + agents.ts send-back loop</td></tr>
          <tr><td>Schedule, budget split, checklist</td><td>Result tabs below the form</td></tr>
        </tbody>
      </table>
      </details>
    </section>
  );
}
