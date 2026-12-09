#!/usr/bin/env node
/**
 * Benchmark on 30 held-out events (data/benchmark-events.json), three methods, same model:
 *   plain  = one prompt, no real-world facts (what a typical entry does)
 *   single = one prompt WITH our real-world fact sheet (isolates the value of grounding)
 *   trio   = GroundTruth: Mastermind -> Workhorse -> coded Devil's Advocate with send-back
 * All three are scored by the SAME deterministic rules (src/lib/rules.ts) on the server.
 * Usage:  BASE_URL=https://your-app.vercel.app node scripts/eval.mjs [limit]
 * Resumable: re-running skips events already in results/benchmark.json.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const BASE = (process.env.BASE_URL || "").replace(/\/$/, "");
if (!BASE) { console.error("Set BASE_URL"); process.exit(1); }
const limit = Number(process.argv[2] || 30);
const OUT = new URL("../results/benchmark.json", import.meta.url);
const MODES = ["plain", "single", "trio"];
const { events } = JSON.parse(readFileSync(new URL("../data/benchmark-events.json", import.meta.url)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function plan(input, mode) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`${BASE}/api/plan`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input, mode }) });
      if (res.status === 429) { await sleep((Number(res.headers.get("retry-after")) || 20) * 1000); continue; }
      const text = await res.text();
      let j;
      try { j = JSON.parse(text); } catch { j = { error: `HTTP ${res.status}: ${text.slice(0, 60)}` }; }
      if (!res.ok || j.error) { if (attempt < 2) { await sleep(5000); continue; } return { error: j.error || res.status }; }
      return j.result;
    } catch (e) {
      if (attempt === 2) return { error: String(e.message || e) };
      await sleep(5000);
    }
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

const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT)) : {};
const rows = Array.isArray(prev.rows) ? prev.rows.filter((r) => MODES.every((m) => r[m] && r[m].errors !== undefined)) : [];
const done = new Set(rows.map((r) => r.id));

function aggregate() {
  const ok = rows.filter((r) => MODES.every((m) => r[m].errors !== undefined) && r.trio.provider !== "rule-based-backup");
  const agg = (k) => {
    const byRule = {};
    ok.forEach((r) => r[k].rules.forEach((x) => (byRule[x] = (byRule[x] || 0) + 1)));
    const errs = ok.reduce((s, r) => s + r[k].errors, 0);
    return { errorsPerPlan: ok.length ? +(errs / ok.length).toFixed(2) : null, plansWithErrors: ok.filter((r) => r[k].errors > 0).length, byRule, avgCalls: ok.length ? +(ok.reduce((s, r) => s + r[k].calls, 0) / ok.length).toFixed(1) : null };
  };
  const out = {
    status: ok.length ? "ok" : "failed",
    n: ok.length, attempted: rows.length, excluded: rows.length - ok.length,
    ranAt: new Date().toISOString(), baseUrl: BASE,
    plain: agg("plain"), single: agg("single"),
    trio: { ...agg("trio"), firstDraftErrorsPerPlan: ok.length ? +(ok.reduce((s, r) => s + r.trio.firstDraftErrors, 0) / ok.length).toFixed(2) : null },
    note: "Errors = Devil's Advocate rule failures of severity 'error' (wrong sums, food below city floor, tasks after the event or in the past, overlapping slots, no rain plan for a rainy outdoor date, unacknowledged holiday clash, impossible budget). Same model and same rules for all three methods.",
    rows,
  };
  writeFileSync(OUT, JSON.stringify(out, null, 1));
  return out;
}

for (const ev of events.slice(0, limit)) {
  if (done.has(ev.id)) continue;
  const row = { id: ev.id, input: ev.input };
  for (const m of MODES) row[m] = summarise(await plan(ev.input, m));
  rows.push(row);
  aggregate();
  console.log(ev.id, MODES.map((m) => `${m}: ${row[m].errors ?? "ERR " + row[m].error}`).join("  "));
}
const out = aggregate();
console.log(JSON.stringify({ n: out.n, plain: out.plain.errorsPerPlan, single: out.single.errorsPerPlan, trio: out.trio.errorsPerPlan }, null, 1));
