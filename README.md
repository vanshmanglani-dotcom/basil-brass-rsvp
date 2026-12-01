# Basil & Brass — RSVP Headcount Agent

**Live app:** https://basil-brass-rsvp-vansh.vercel.app
AI Mid-term build (Mesa School of Business, Section A).

The host uploads one event's guest list (.xlsx). The agent:

1. **Validates the file.** If a sheet is missing, the guest list is empty, a guest has no email, an email is invalid or duplicated, the host email is missing, or the numbers make no sense, it tells the host exactly what's wrong (on screen, in the API response and by email when there's a host address) and **sends nothing to guests**.
2. **Emails every guest once.** It asks whether they're coming, whether they're bringing anyone, and any dietary requirements.
3. **Reminds non-repliers** every `reminder_gap_minutes`, at most **2 reminders**.
4. **Reads free-text replies** with an LLM (Vercel AI Gateway). Deterministic rules act as a guard-rail and as the fallback, so "will bring my wife" = +1 and "maybe, let me check" = unclear.
   - Unclear/"maybe" gets **one clarification email**. If it's still unclear, the guest counts as not attending.
   - Declined guests and anyone asking to be left alone are **never emailed again**.
5. **Applies venue capacity**, counting guests and plus-ones. **VIPs are seated first**, then everyone else **in reply order**. Parties that don't fit are **WAITLISTED** and told so by email.
6. **When the RSVP window closes**, it sends:
   - `[EV-ID] ESCALATION [Gxxx]` to the host for each VIP who never replied (not counted).
   - `[EV-ID] Final headcount` to the host, with one line per guest (`G001 | ATTENDING | 2`), the total headcount including plus-ones, and a count of each dietary requirement.
7. Every email subject starts with `[EVENT_ID]`. The system **never contacts the caterer**.

## Verified
- 30 unit tests (`npm test`): engine, reply parsing, validation and edge cases (VIP bumping, oversized parties, change of mind, opt-outs, single clarification, max 2 reminders, late replies, messy spreadsheets).
- 41 live checks against the deployed app: every upload format, 18 kinds of invalid input (all return 400 with clear errors and nothing sent), 120-guest lists, parallel uploads, exact Final headcount format, and auto-close of the RSVP window with no browser open.

## Input format
| Sheet | Columns |
|---|---|
| `Guests` | guest_id, name, email, vip (Yes/No) |
| `Event` | event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes |

Template: `GET /api/template`

## API
- `POST /api/upload`: multipart field `file` (or the raw .xlsx body). Returns `200 {ok:true, runId, ...}` or `400 {ok:false, errors:[...]}`.
- `GET /api/runs/{runId}`: full state, outbox and final report.
- `POST /api/runs/{runId}/reply` `{guest_id, text}`: simulate an inbound reply through the same pipeline.
- `POST /api/runs/{runId}/close`: demo helper that closes the window now.
- `GET /api/tick`: one processing pass (poll inbox, send due reminders, close windows). It runs automatically in a self-renewing background loop.

## Architecture
Next.js on Vercel · Neon Postgres (state) · Gmail SMTP/IMAP (send + read replies) · Vercel AI Gateway (reply understanding).
`lib/engine.js` is a pure, unit-tested state machine. State changes only after an email is actually sent, so failed sends are retried.

```
npm install && npm test && npm run dev
```
Env: `DATABASE_URL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, optional `AI_GATEWAY_API_KEY`, `AI_MODEL`. Without Gmail credentials the app runs in simulation mode, where emails are recorded in the outbox.
