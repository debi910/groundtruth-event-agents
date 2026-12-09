# Changelog

All work was created on 2026-12-09 (IST) during the PromptWars × Syntax Squad build window (10:30–14:30 IST). Repository created 11:25 IST.

## 2026-12-09
- 11:35 IST: Project scaffold (Next.js 15, TypeScript, Zod, @google/genai).
- 11:45 IST: Real-data grounding: DoPT 2027 gazetted holidays, VenueLook Dec 2026 per-plate medians for 12 cities, Open-Meteo 10-year rain climatology.
- 11:50 IST: Devil's Advocate rule engine (10 coded checks), Mastermind / Workhorse / Devil's Advocate loop with targeted send-back (max 2 rounds), single-prompt baseline, labelled rule-based backup.
- 12:00 IST: Web UI (samples, agent room, live re-check of edits, Google Calendar / Maps links, .ics export), API with rate limit and security headers, Dockerfile for Cloud Run.
- 12:05 IST: 82 Vitest tests (rules, agents loop with fake model, data, weather, guards, exports, service).
- 12:20 IST: README (evaluator table, coverage, data licences), PROMPTS.md, 30-event benchmark set + eval script; Gemini 3.x model defaults.
- 11:47 IST: Deployed to Vercel: https://groundtruth-event-agents.vercel.app
- 11:58 IST: Fix serverless timeout (per-call 20 s timeout, 38 s loop budget); benchmark adds 'plain' baseline (no facts) and is resumable.
- 12:15 IST: Benchmark results (25/30 scored): avoidable errors plain 23, single+facts 11, trio 1.
- 12:20 IST: CI (typecheck, lint 0 warnings, coverage gate, build), API tests, origin check, SECURITY.md, Google services table, 44px targets.
- 12:32 IST: Fix: live re-check uses the inputs the plan was made for; banner when the form changes after planning.
- 12:38 IST: Research-backed checks: CBSE 2027 exam clash (R11), funded rain backup (R7b), real flood incident links; 97 tests.
- 12:45 IST: What-if date finder (±14 days, code-scored on rain/holiday/exam data, one-click re-plan); 100 tests.
- 12:42 IST: Weekday-correct dates in checklist and title (computed in code).
- 13:00 IST: Audit pass: rules split into one function per check, UI split into components, complexity ≤15 at 0 lint warnings, PostCSS override (npm audit 0), verified-results and edge-case tables.
- 13:05 IST: UI redesign: hero with agent pipeline graphic and benchmark proof, one-click sample cards, readiness gauge, fact tiles, budget bar, schedule timeline, tabbed agent room, benchmark bars; complexity ≤15 kept.
- 13:20 IST: Fix: rule-based backup now funds the rain tent from its largest line, so its budget still totals 100% (found on a live AI timeout). Test added (102 tests).
- 13:45 IST: README: demo video link and app screenshots (docs/screens).
