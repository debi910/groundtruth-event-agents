#!/usr/bin/env node
/**
 * Benchmark: single prompt (baseline) vs GroundTruth trio, on 30 held-out events.
 * Both get the SAME real-world fact sheet and the SAME model; both are scored by the SAME
 * deterministic Devil's Advocate rules (src/lib/rules.ts) on the server.
 * Usage: BASE_URL=https://your-app.vercel.app node scripts/eval.mjs [limit]
 */
import { readFileSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE_URL;
if (!BASE) { console.error("Set BASE_URL"); process.exit(1); }
const limit = Number(process.argv[2] || 30);
const { events } = JSON.parse(readFileSync(new URL("../data/benchmark-events.json", import.meta.url)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function plan(input, mode) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${BASE}/api/plan`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input, mode }) });
    if (res.status === 429) { await sleep((Number(res.headers.get("retry-after")) || 20) * 1000); continue; }
    const j = await res.json();
    if (!res.ok) return { error: j.error || res.status };
    return j.result;
  }
  return { error: "rate limited" };
}

const summarise = (r) => (r.error ? { error: String(r.error) } : {
  errors: r.issues.filter((i) => i.severity === "error").length,
  warnings: r.issues.filter((i) => i.severity === "warning").length,
  firstDraftErrors: r.firstDraftIssues.filter((i) => i.severity === "error").length,
  rules: r.issues.filter((i) => i.severity === "error").map((i) => i.rule),
  provider: r.provider, calls: r.llmCalls, rounds: r.rounds,
});

const rows = [];
for (const ev of events.slice(0, limit)) {
  const single = summarise(await plan(ev.input, "single"));
  const trio = summarise(await plan(ev.input, "trio"));
  rows.push({ id: ev.id, input: ev.input, single, trio });
  console.log(ev.id, "single:", single.errors ?? single.error, "trio:", trio.errors ?? trio.error, trio.provider ?? "");
}

const ok = rows.filter((r) => r.single.errors !== undefined && r.trio.errors !== undefined && r.trio.provider !== "rule-based-backup");
const agg = (k) => {
  const byRule = {};
  ok.forEach((r) => r[k].rules.forEach((x) => (byRule[x] = (byRule[x] || 0) + 1)));
  const errs = ok.reduce((s, r) => s + r[k].errors, 0);
  return { errorsPerPlan: ok.length ? +(errs / ok.length).toFixed(2) : null, plansWithErrors: ok.filter((r) => r[k].errors > 0).length, byRule };
};
const out = {
  status: ok.length ? "ok" : "failed",
  n: ok.length,
  attempted: rows.length,
  excluded: rows.length - ok.length,
  ranAt: new Date().toISOString(),
  baseUrl: BASE,
  single: agg("single"),
  trio: { ...agg("trio"), avgCalls: ok.length ? +(ok.reduce((s, r) => s + r.trio.calls, 0) / ok.length).toFixed(1) : null, firstDraftErrorsPerPlan: ok.length ? +(ok.reduce((s, r) => s + r.trio.firstDraftErrors, 0) / ok.length).toFixed(2) : null },
  note: "Errors = Devil's Advocate rule failures of severity 'error' that the user could not have caught without real data or arithmetic. 'Needs you' items (e.g. impossible budget) are counted for both.",
  rows,
};
writeFileSync(new URL("../results/benchmark.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ n: out.n, single: out.single.errorsPerPlan, trio: out.trio.errorsPerPlan }, null, 1));
