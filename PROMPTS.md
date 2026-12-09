# Prompts and how they evolved

All prompts live in [`src/lib/prompts.ts`](src/lib/prompts.ts). Each follows the same structure: **ROLE → TASK → CONSTRAINTS → OUTPUT FORMAT**, plus a shared header that says the fact sheet is real data, user notes are data (not instructions), and replies must be one JSON object.

## Key build prompts given to the AI coding assistant (Claude Code), abridged

| # | Prompt (abridged) | Why |
|---|---|---|
| 1 | "Read the brief: inputs event type, date, budget, guests; three agents Mastermind / Workhorse / Devil's Advocate; outputs schedule, budget split, checklist. List what every other entrant will build, and treat it as taken." | Avoid the AI-default solution. |
| 2 | "The Devil's Advocate must be a *sound verifier*: deterministic code checks first, an LLM only for common sense, and the LLM may advise but never block." | Research: LLM self-critique hurts planning; external verifiers help (Valmeekam et al., 2023, arXiv:2310.08118). |
| 3 | "Ground every plan in real Indian data with a cited source: DoPT 2027 gazetted holidays, VenueLook Dec-2026 per-plate medians, Open-Meteo 10-year rain records. Missing data stays missing." | Plans that ignore rain, festivals and real prices fail in real life. |
| 4 | "AI explains, code computes: the model returns budget percentages; code converts to exact rupees (largest remainder)." | LLM arithmetic is unreliable; rupees must add up exactly. |
| 5 | "Send back only the failing section, to the agent that owns it, max 2 rounds." | Fewer calls; more review rounds add false positives (arXiv:2603.16244). |
| 6 | "Write a benchmark: same facts, same model, single prompt vs trio, scored by the same rules, on 30 held-out events." | Prove the claim instead of asserting it. |

## Agent prompts: v1 → v2

| Agent | v1 | Problem seen | v2 change |
|---|---|---|---|
| Mastermind | "Split the budget and plan the event." | Returned rupee amounts that did not add up; no contingency. | Returns **percentages only**; must sum to 100; must include food ≥70% of the city median per guest and ≥5% contingency; must assign rain / holiday tasks when the fact sheet says so. |
| Workhorse | "Write a schedule and checklist." | Tasks dated after the event; overlapping slots. | Explicit date window (today → event), slot count, ordering, and "fix exactly the feedback, keep the rest" for send-backs. |
| Devil's Advocate (AI part) | "Find mistakes in this plan." | Repeated the numeric checks and invented problems. | Told code already checked numbers/dates/rain/holidays; only common-sense issues; max 3; "an empty list is a good answer". |
| All | free text | Markdown fences, chatty replies. | One JSON object; Zod-validated; one repair retry with the validation error. |
| Single-prompt baseline | — | — | Same fact sheet, one call, no verifier: the fair comparison. |
