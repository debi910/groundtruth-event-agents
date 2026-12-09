# Security

- **Secrets:** `GEMINI_API_KEY` / `GROQ_API_KEY` live only in server environment variables (Vercel / Cloud Run). They are never sent to the browser or committed (`.env*` is git-ignored; `.env.example` has empty values).
- **Input:** every request body is validated with a strict Zod schema (allowlisted enums for event type, city, venue, food; bounded numbers; real calendar dates; unknown fields rejected). Free-text notes are sanitised (control chars, angle brackets, role prefixes and "ignore previous instructions" patterns removed) and fenced as `<user_notes>` data in prompts.
- **Model output:** every agent reply is parsed and validated with Zod before use; numbers and dates are recomputed and checked by code.
- **API:** same-origin check (403), 4 KB body cap (413), per-IP rate limit (429), generic error messages (no stack traces).
- **Headers:** CSP (`default-src 'self'`, `frame-ancestors 'none'`), HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy; `X-Powered-By` removed.
- **Rendering:** React escaping only; no `dangerouslySetInnerHTML`. External links use `rel="noopener noreferrer"`.
- **Container:** non-root user, standalone output, health check.

Report issues via GitHub issues on this repository.
