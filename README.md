# GroundTruth: Event Manager AI

> Three AI agents plan your event. A Devil's Advocate checks the plan against the real world (10 years of rain records, India's official 2027 holiday list and city plate prices) and sends mistakes back before you book anything.

**Live demo:** https://groundtruth-event-agents.vercel.app · **Built for:** PromptWars × Syntax Squad (Hack2skill), 9 Dec 2026 · **Built solo** within the 10:30–14:30 IST window (see [CHANGELOG](CHANGELOG.md)).

**Demo video (77 s):** https://youtu.be/rxigQmz-fMU

| | |
|---|---|
| ![Home: three-agent pipeline and benchmark proof](docs/screens/hero.jpg) | ![Diwali clash flagged, what-if dates computed by code](docs/screens/diwali-check.jpg) |
| ![Budget split in exact rupees](docs/screens/budget.jpg) | ![Devil's Advocate sends work back, then asks you](docs/screens/send-back.jpg) |

![Benchmark: 23 vs 11 vs 1 avoidable mistakes](docs/screens/benchmark.jpg)

On 7 July 2026, rain left up to two feet of water in a marriage garden on CAT Road, Indore, and the groom carried the bride through it to the mandap ([Free Press Journal](https://www.freepressjournal.in/indore/groom-carries-bride-from-flooded-mandap-after-heavy-rain-lashes-wedding-venue-in-indore-video)). A plan generator would happily have booked that lawn. GroundTruth would not: an outdoor July date in a city where it rains on most of those days fails a coded check until the plan has a rain backup.

## Chosen vertical
Event planning for Indian households, colleges, companies and community groups: weddings, birthdays, corporate offsites, college fests, community pujas, across 12 cities.

## Approach and logic
1. **Ground first (code).** From the user's inputs, code builds a fact sheet with sources:
   - **Rain:** share of days with ≥2.5 mm rain (IMD's "rainy day") within ±3 days of the date, over the last 10 years, from the [Open-Meteo historical archive](https://open-meteo.com/en/docs/historical-weather-api). It adds a live forecast if the event is within 14 days.
   - **Holidays:** gazetted holidays within ±1 day, from the [DoPT 2027 list](https://www.staffnews.in/2026/07/list-of-holidays-for-the-year-2027-gazetted.html).
   - **Board exams:** whether the date falls in the CBSE 2027 Class 10/12 exam window, from the [official date sheet (All India Radio)](https://newsonair.gov.in/cbse-releases-2027-board-exam-date-sheet-exams-begin-16th-february/).
   - **Food prices:** the city's median price per plate from the [VenueLook Venue Price Index, Dec 2026](https://www.venuelook.com/costs/venue-prices-in-india) (35,845 listings).
2. **Mastermind (Gemini)** breaks the job down and assigns it. It returns a budget split *as percentages* and instructions for each section.
3. **Code computes rupees.** Percentages become exact rupee amounts using the largest-remainder method, so every line adds up to the total, to the rupee.
4. **Workhorse (Gemini)** completes each step: the day-of schedule and a dated checklist.
5. **Devil's Advocate** checks for mistakes and sends work back:
   - **12 coded checks** in [`src/lib/rules.ts`](src/lib/rules.ts): budget sums, food per guest vs the city median, contingency, due dates between today and the event, lead time, slot overlaps, rain plan, **funded rain backup**, holiday clash, **CBSE board-exam clash**, required tasks per event type, and plan depth.
   - **Targeted send-back:** only failing sections go back, only to the agent that owns them (budget to Mastermind, schedule and checklist to Workhorse), for at most 2 rounds.
   - **AI common-sense pass:** advisory only, so it never blocks a plan.
   - **Human escalation:** issues no split can fix (for example, the whole budget per guest is below the city's food floor) go to **you**, not back to the AI.
6. **What if you moved the date?** Code scores every date within ±2 weeks on the same real data (10-year rain, holidays, exam window) and offers the 3 safest, each with one-click re-plan. No AI is involved, so the numbers can't be hallucinated.
7. **You edit, it re-checks.** Change any budget line and the same rules re-run instantly in the browser.

Why this design: LLMs critiquing their own plans make them *worse*, while external sound verifiers help ([Valmeekam, Marquez & Kambhampati, arXiv:2310.08118](https://arxiv.org/abs/2310.08118)). Extra review rounds add false positives ([arXiv:2603.16244](https://arxiv.org/pdf/2603.16244)). So the Devil's Advocate is mostly code, and the loop is capped.

## Results: ours vs a single prompt
See [`results/benchmark.json`](results/benchmark.json), produced by [`scripts/eval.mjs`](scripts/eval.mjs) on the 30 held-out events in [`data/benchmark-events.json`](data/benchmark-events.json). The events cover 6 cities × 5 types, with monsoon dates, holiday dates and tight budgets. The setup is fair: the **same fact sheet, same model and same checks** for both methods.

**Run on 9 Dec 2026 against the live app with Gemini 3.5 Flash-Lite. 25 of 30 events were scored.**

| Method | Avoidable errors in 25 plans | Errors per plan | Plans with ≥1 error | Model calls per plan |
|---|---|---|---|---|
| Plain single prompt (what a typical entry does) | 23 | 1.16 | 21/25 | 1 |
| Single prompt + our real-world fact sheet | 11 | 0.68 | 14/25 | 1 |
| **GroundTruth trio (coded Devil's Advocate + send-back)** | **1** | **0.28** | **7/25** | 3.7 |

**Ours: 1 avoidable mistake in 25 plans. Plain AI: 23.**
- The plain prompt's mistakes were unacknowledged holiday clashes (13), food money below the city's plate floor (14), a missing rain plan, and an overlapping slot.
- Real-world facts alone halve the mistakes. The Devil's Advocate loop removes almost all the rest.
- 6 events have a budget per guest that no split can fix. Every method scores one unavoidable error there, and GroundTruth hands it to the user as "Needs you" instead of pretending.
- **Not scored:** in 5 events (E19, E24, E27, E29, E30), the trio hit the free-tier quota or the 38-second time budget and fell back to the labelled rule-based plan. Those 5 are excluded for all three methods.
- The benchmark ran at 12:10 IST with the first 10 checks. R7b (funded rain backup) and R11 (exam clash) were added afterwards and are not in these numbers.
- The checks are our own rules. That's a limitation: they measure the mistakes we chose to check for, not overall plan quality.

## How the solution works
```
Browser form ──► /api/plan (Zod, rate limit, size cap)
                    │
                    ├─► grounding.ts ── Open-Meteo archive (rain) · DoPT holidays · VenueLook medians
                    ├─► Mastermind (Gemini) ─► % split ─► money.ts (exact ₹)
                    ├─► Workhorse (Gemini) ─► schedule + checklist
                    └─► Devil's Advocate ─► rules.ts (10 checks) ─► targeted send-back (≤2) ─► AI advisory
                                                          └─► "Needs you" items for the user
Browser: agent room · first draft vs now · live re-check of edits · Google Calendar / Maps links · .ics / JSON export
```

## Evaluation focus areas

| Area | Evidence |
|---|---|
| **Problem alignment** | The exact inputs (type, date, budget, guests), the three named agents with the brief's roles, and the three outputs (schedule, budget split, checklist). See the coverage table below. |
| **Code quality** | Strict TypeScript (`strict`, `noUncheckedIndexedAccess`), pure functions for rules, money, dates and data. The model is dependency-injected, ESLint has a complexity limit, and modules are small. |
| **Security** | Server-side keys only, same-origin check, see [SECURITY.md](SECURITY.md), Zod `.strict()` on input and on **every LLM output**, prompt-injection filtering on notes, and user notes fenced as data in prompts. Also a per-IP rate limit, a 4 KB body cap, CSP/HSTS/X-Frame-Options/nosniff headers, no `dangerouslySetInnerHTML`, and `.env` git-ignored. |
| **Efficiency** | Code does all the maths. Only failing sections are re-generated, so a clean plan takes 3 model calls. Results are cached in an LRU (plans and rain lookups), the rain data comes from one archive call per city and date, and `output: standalone` keeps the build small. |
| **Testing** | **102 Vitest tests in 9 files, with a coverage gate (≥85% lines; currently ~94%) enforced in GitHub Actions CI along with typecheck, lint at 0 warnings, and build.** They cover every rule, the API (400/403/413/429/200), the agent loop with a scripted fake model (send-back routing, round cap, human escalation, JSON repair), data integrity, rain maths and failure modes, guards, exports and the service. Run `npm test`. |
| **Accessibility** | Skip link, labelled controls and fieldsets, `aria-live` agent room and status, `role=alert` errors, ARIA tabs, focus moved to results, visible focus rings, reduced-motion support, and colour-plus-text severity tags. |
| **Google services** | **Gemini** via the official `@google/genai` SDK (server-side). **Google Calendar** add-event links for every task, a **Google Maps** venue search, and a **Cloud Run** Dockerfile with `/api/health`. |

## Verified quality results (run 9 Dec 2026, 13:00 IST; CI re-runs on every push)

| Command | Result |
|---|---|
| `npm test` | 102 / 102 tests pass (9 files) |
| `npm run coverage` | 93.7% lines · 91.2% statements · 93.4% functions · 83.6% branches (gate: ≥85% lines) |
| `npm run typecheck` | 0 errors (`strict`, `noUncheckedIndexedAccess`) |
| `npm run lint` | 0 errors, 0 warnings; cyclomatic complexity ≤ 15 enforced |
| `npm audit --omit=dev` | 0 vulnerabilities (PostCSS pinned via `overrides`) |
| `npm run build` | OK; 103 kB shared JS; no UI kit; 5 runtime dependencies |

## Accuracy: edge cases handled (each backed by a test)

| Input | What happens | Test |
|---|---|---|
| Date in the past | Error "date has already passed", sent to you | `tests/rules.test.ts` R5 |
| ₹2,00,000 for 500 guests in Pune | "Needs you": below the city's food floor, no split can fix it | R2 human escalation |
| Food under 70% of the city median | Sent back to Mastermind, re-split | agents send-back test |
| Outdoor date with high real rain risk | Needs a backup task **and** money for it | R7, R7b |
| Event on Diwali / ±1 day of a gazetted holiday | Early-booking task required | R8 |
| Date in CBSE board-exam window | Exam-aware guest task suggested | R11 |
| Year without holiday data | Shown as "not covered", never guessed | data test |
| Rain API down | "Rain data unavailable", rain rules skipped | weather tests |
| Model returns broken JSON | One repair retry with the Zod error, then fallback | agents test |
| Model keeps failing checks | Stops after 2 rounds, shows remaining issues | round-cap test |
| No API key / quota exhausted | Labelled rule-based backup plan, still checked | service + API tests |
| "Ignore previous instructions" in notes | Removed and fenced as data | schema test |
| Unknown city, fake date (30 Feb), extra fields | 400 with details | API + schema tests |
| Cross-site request / >4 KB body / flooding | 403 / 413 / 429 | API tests |
| User edits a budget line | Instant re-check; sum mismatch flagged | R1 edit test |

## Google services used

| Service | What it does here | File |
|---|---|---|
| Gemini API (`@google/genai`, Gemini 3.5 Flash-Lite → 3.8 Flash) | Mastermind, Workhorse and the Devil's Advocate common-sense pass, with JSON output | `src/lib/llm.ts`, `src/lib/agents.ts` |
| Google Calendar | An "Add" link on every checklist task (all-day event on its due date) | `src/lib/export.ts` |
| Google Maps | A venue search for the chosen city and venue type | `src/lib/export.ts` |
| Google Cloud Run | Production Dockerfile (standalone, non-root, health check) | `Dockerfile`, `src/app/api/health/route.ts` |

## Requirement coverage

| Brief | Where |
|---|---|
| User enters event type, date, budget, number of guests | `src/components/Planner.tsx`, validated in `src/lib/schema.ts` |
| Mastermind: breaks down and assigns the task | `runTrio` in `src/lib/agents.ts`, `MASTERMIND_SYSTEM` |
| Workhorse: completes each step | `src/lib/agents.ts`, `WORKHORSE_SYSTEM` |
| Devil's Advocate: checks for mistakes and sends work back | `src/lib/rules.ts`, plus the send-back loop in `agents.ts` and `CRITIC_SYSTEM` |
| Schedule, budget split and checklist | Result tabs, with `.ics` and JSON export |
| Build and deploy a web app | Next.js on Vercel, plus a Dockerfile for Cloud Run |

## Data sources and licences
| Data | Source | Licence / terms | Coverage | Real or proxy |
|---|---|---|---|---|
| Rain history | Open-Meteo Historical API (ERA5) | CC BY 4.0 | 10 years, daily, by coordinates | **Real** reanalysis; known to over-count light-rain days vs rain gauges, so treat the % as an upper bound |
| Live forecast | Open-Meteo Forecast API | CC BY 4.0 | ≤14 days ahead | **Real** |
| Holidays | DoPT O.M. 12/2/2023-JCA (16 Jul 2026), via staffnews.in | Government order (public) | 2027 only; other years shown as "not covered" | **Real** |
| Board exams | CBSE 2027 date sheet via All India Radio News | Government announcement (public) | 16 Feb – 9 Apr 2027 | **Real** |
| Per-plate prices | VenueLook Venue Price Index, Dec 2026 | Public web page, cited, figures only | 12 cities, veg median; non-veg derived from national ratio | **Real** listing *starting* prices; a **proxy** for final bills |

## Real vs simulated
| Component | Status |
|---|---|
| Gemini agents | **REAL** (needs `GEMINI_API_KEY`); Groq fallback **REAL** if a key is set |
| Rain, holidays, plate prices | **REAL** data, cited in the UI |
| Rule-based backup plan | Used **only** if no AI is reachable; clearly labelled in the UI |
| Vendor names and quotes | **Not provided.** We never invent vendors or phone numbers |

## Assumptions made
- Food at or below 70% of the city's median plate price is treated as unrealistic. The median is a listing *starting* price, so real bills are usually higher, which makes this a conservative floor.
- At least 5% contingency.
- Typical lead times: wedding 90 days, fest 45, corporate and puja 30, birthday 14.
- Holiday clash means ±1 day of a central gazetted holiday. State holidays are not covered.

## Where it stops
- It never invents vendors, prices or holidays. Missing data is shown as missing.
- It escalates budget-per-guest and lead-time problems to the user instead of "fixing" them.
- The AI critic advises but cannot block. Coded rules decide.

## Run it (under 5 commands)
```bash
git clone https://github.com/debi910/groundtruth-event-agents && cd groundtruth-event-agents
npm install
cp .env.example .env   # add GEMINI_API_KEY (free at aistudio.google.com)
npm run dev            # http://localhost:3000 — or: npm test
```
Deploy to Cloud Run: `gcloud run deploy groundtruth --source . --region asia-south1 --set-env-vars GEMINI_API_KEY=...`

## Key prompts
See [PROMPTS.md](PROMPTS.md): the build prompts, and every agent prompt from v1 to v2 with the reason for each change.

## How I used AI
I (Debi) chose the problem angle after a competitor and research scan, and set the rules: real data only, code computes, a coded Devil's Advocate, and an honest benchmark. I also approved the scope and tested the app. Claude Code (an AI coding assistant) did the research, wrote the code, tests and drafts, and I directed and reviewed it.
