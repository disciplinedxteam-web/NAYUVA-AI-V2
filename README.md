# Nayuva AI — Care Beyond Discharge

**Team code: HWA26-9SU6** · HackWithAditya 2026 · Phase 2 submission

Nayuva AI keeps newborn families and their hospital care team connected for the first 42 days after discharge. Parents speak with a voice assistant in their own language; the care team receives structured, triaged updates. Every medical decision stays with a human clinician.

| | |
|---|---|
| 🔗 **Live prototype (nothing to install)** | https://health.nayuva.dev |
| 📦 **Source code** | https://github.com/disciplinedxteam-web/NAYUVA-AI-V2 |
| 🧪 **Proof it is tested** | `./start.sh test` — 278 tests, coverage table, no keys needed |

## Contents

1. [Try it](#1-try-it)
2. [Run it locally with one command](#2-run-it-locally-with-one-command)
3. [Tests: the three NFR checks](#3-tests-the-three-nfr-checks)
4. [Phase 1 vs Phase 2](#4-phase-1-vs-phase-2)
5. [Phase-2 requirements: where to find each one](#5-phase-2-requirements-where-to-find-each-one)
6. [Architecture](#6-architecture)
7. [Environment variables](#7-environment-variables)
8. [Performance: check-in under 2 minutes](#8-performance-check-in-under-2-minutes)

## 1. Try it

**Fastest:** open https://health.nayuva.dev and sign in with a demo login. Everything works there, including Svara voice check-ins.

### Demo logins

Made-up data only. Every demo password is `Nayuva@2026`.

| Role | Email | Opens |
|---|---|---|
| Parent | `lakshmi@nayuva.health` | Caregiver dashboard for baby Ananya Iyer |
| Nurse | `kavita@nayuva.health` | Care Updates (triage), Care Plan, Reports |
| Doctor | `dr.ananya@nayuva.health` | Escalated check-ins for her own babies |
| Hospital admin | `admin@nayuva.health` | Staff and audit log only, never patient records |

### Browser & Audio Verification

- **Recommended Browsers:** Google Chrome, Microsoft Edge, Brave (microphone and WebRTC support for Svara voice check-ins and Milan video visits).
- **Permissions:** Allow microphone access when testing Svara daily check-ins and Lekha clinical consultation listening.
- **Mobile Responsive:** Below 768 px the dashboard menu becomes a slide-out drawer.

## 2. Run it locally with one command

Prerequisites: Git, plus **either** Docker **or** Node.js 22+.

**Step 1 — get the code** (either way):

```bash
git clone https://github.com/disciplinedxteam-web/NAYUVA-AI-V2.git
cd NAYUVA-AI-V2
```

or unzip `HWA26-9SU6_code.zip` and `cd HWA26-9SU6_code`.

**Step 2 — one command** (from inside that folder):

| Way | Command | Then open |
|---|---|---|
| Start script (macOS, Linux, WSL) | `./start.sh` | http://localhost:8080 |
| Docker | `docker compose up --build` | http://localhost:8080 |

Both install everything themselves. `./start.sh` creates `.env.local` from `.env.example` on its first run; with Docker, copy it yourself (`cp .env.example .env.local`) before adding keys.

**What works with and without keys**

| | No keys (fresh clone) | With the two keys in `.env.local` |
|---|---|---|
| All 278 automated tests, coverage, end-to-end test | ✅ | ✅ |
| Website and sign-in page open | ✅ | ✅ |
| Sign-in, dashboards, saved data | ❌ | ✅ |
| Svara voice, Lekha drafts, Sutra answers, read aloud | ❌ | ✅ |

The two keys (`SUPABASE_SERVICE_ROLE_KEY`, `SARVAM_API_KEY`) are secrets, so they are never committed; they are shared with judges privately. Without them, use the live prototype above to see the full product.

## 3. Tests: the three NFR checks

**The tests need no keys, no database and no network.**

| NFR check | Command | What you should see |
|---|---|---|
| **One-command setup** | `./start.sh` (app) or `./start.sh test` (tests) | Installs, then `Starting Nayuva AI on http://localhost:8080`, or the coverage table |
| **Automated test coverage ≥ 60%** | `npm run test:coverage` | `Tests 278 passed (278)` and a Coverage summary; the command **fails** below 60% |
| **End-to-end test of the main flow** | `npm run test:e2e` | 14 numbered steps, each with ✓ |

Other commands: `npm test` (every test, about 10 seconds), `npm run test:perf` (check-in speed), `docker compose run --rm tests` (tests inside Docker).

### Coverage

Measured over the backend and logic: everything in `src/lib/` (rules, server functions, server helpers) and `src/routes/api/` (the endpoints outside services call). Three error-page files supplied by the hosting platform are left out.

| Statements | Branches | Functions | Lines |
|---|---|---|---|
| 83.9% | 71.1% | 84.6% | 90.9% |

### End-to-end test

`src/test/e2e-checkin-flow.test.ts` walks one check-in through every role, in order:

1. A stranger and a wrong password are refused.
2. The nurse signs in and creates a Care Plan, which gives the family its own login (only a salted password hash is stored).
3. The family signs in and starts today's Svara check-in.
4. A conversation that ends too early never becomes a Health Card.
5. A finished conversation becomes a draft whose Priority / Review / Routine category comes from the fixed triage rules, even when the AI model says "Routine".
6. The family approves; the Health Card reaches the care team exactly once.
7. The family cannot triage or open another baby.
8. The nurse sees it waiting and escalates it to the baby's own doctor.
9. A doctor who is not assigned to the baby sees nothing.
10. The assigned doctor reviews it.
11. The family sees the result without the clinician's private note.
12. The nurse's monthly report counts it, with no names.
13. The admin is shut out of patient records but sees each step in the audit trail.
14. Signing out ends the session on the server.

The sign-in, role checks, input checks, triage rules, audit trail and report maths in this test are the app's own code. Four outside edges are replaced by in-memory stand-ins (`src/test/helpers/care-harness.ts`): the framework's request transport, the browser cookie jar, the database, and the Sarvam AI service. It does not drive a real browser or place a real call.

### Clinical Safety & Privacy Principles

- **Zero Autonomous Prescriptions:** AI models (Svara, Sutra, Lekha) extract reported facts only; all diagnosis, triage validation, and care plan edits remain 100% human-authorized.
- **Zero Real Patient Data:** All demo profiles, medical histories, and phone numbers are synthetic test records.
- **Deterministic Triage Safety:** Emergency triggers (e.g., respiratory distress, hypothermia) evaluate on deterministic rule sets before any model inference.

## 4. Phase 1 vs Phase 2

Phase 2 began on 18 Dec 2026 at 5:00 PM IST. Every Phase-2 commit is listed in [`docs/PHASE2-COMMITS.md`](docs/PHASE2-COMMITS.md).

| Area | Phase 1 (before 18 Dec, 5 PM) | Added in Phase 2 (18–20 Dec) |
|---|---|---|
| Care plan and check-ins | Care Plan, Svara voice check-ins, Milan appointments | Vaccination step in the Care Plan, language choice, automatic reminders (check-in due or missed, appointment tomorrow), nurse follow-up list |
| Triage | Category suggested by the AI model | WHO-based question bank, fixed rules for Priority / Review / Routine, emergency stop with nearest hospital, WHO weight chart |
| Care team dashboard | Care Updates, Taal activity view | Nurse-to-doctor escalation queues, follow-up calls logged, monthly outcome report with charts and PDF |
| Security | Parent, nurse, doctor and admin sign-in | 403 and 429 screens, rate limits, salted password hashes, audit log filters |
| Languages and access | Voice check-ins in several languages; website text in English only | English / Telugu / Hindi switch on every screen, read aloud, five-step replayable guide |
| Quality | Unit tests for the care rules (20 test files) | 278 tests in 32 files, 60% coverage gate, end-to-end test, one-command setup, five-question check-in |

## 5. Phase-2 requirements: where to find each one

| # | Requirement | What is built | Where in the code |
|---|---|---|---|
| R1 | Care plan and home check-ins | Nurse creates the Care Plan; daily Svara check-in in English, Telugu or Hindi; a missed check-in is flagged to the nurse once it is 6 hours overdue; appointment reminder the day before | `src/lib/care-domain.ts`, `src/lib/day-protocol.ts`, `src/lib/reminders.ts` |
| R2 | Danger-sign triage | WHO-based questions; fixed rules give Priority / Review / Routine; a Priority danger sign ends the check-in and shows the nearest hospital; weight plotted on a WHO chart | `src/lib/who-question-bank.ts`, `src/lib/triage-rules.ts`, `src/lib/emergency.ts`, `src/lib/growth-data.ts` |
| R3 | Care team dashboard | Babies listed by category; follow-up calls logged per baby; nurse escalates to the baby's doctor; monthly outcome report | `src/lib/staff-domain.ts`, `src/lib/report-domain.ts`, `src/components/care/reports-workspace.tsx` |
| R4 | Roles and data protection | Four roles checked on the server (403); inputs validated; rate limits (429); salted password hashes; secrets only in `.env.local`; audit log for the admin | `src/lib/care-session.server.ts`, `src/lib/security.ts`, `src/lib/passwords.ts`, `src/routes/admin.$section.tsx` |
| R5 | Telugu, Hindi and accessibility | Language switch on every screen; read aloud in the chosen language; five-step guide that can be replayed | `src/lib/live-translate.ts`, `src/lib/read-aloud.ts`, `src/lib/onboarding.ts` |
| NFR | Performance, tests, setup | Five-question check-in; 278 tests with a 60% gate; end-to-end test; `./start.sh` and Docker | `src/test/`, `vitest.config.ts`, `start.sh`, `docker-compose.yml` |

## 6. Architecture

```text
  Parent (browser or phone call)            Nurse · Doctor · Admin (browser)
              │                                          │
              ▼                                          ▼
 ┌────────────────────────────────────────────────────────────────────────┐
 │ WEB APP  TanStack Start · React 19 · Tailwind        src/routes, src/components │
 │ Svara · Milan · Lekha · Sutra · Taal · Reports · language switch · read aloud  │
 └───────────────────────────────────┬────────────────────────────────────┘
                                     │ server functions (src/lib/care.functions.ts)
                                     ▼
 ┌────────────────────────────────────────────────────────────────────────┐
 │ SERVER  every request: session → role check (403) → input check →       │
 │         rate limit (429) → action → audit log                           │
 │ FIXED RULES  triage-rules · emergency · reminders · report-domain       │
 └──────────┬──────────────────────────┬──────────────────────────┬───────┘
            ▼                          ▼                          ▼
   Supabase Postgres              Sarvam AI                 OpenStreetMap
   row-level security       voice agent, speech-to-text,   nearest hospital
   on every table           text-to-speech, translation    (free, no key)
            ▲                          │
            └──── /api/public/sarvam-* ┘  the voice agent fetches questions,
                                          saves answers and reports the call end
```

**Tech stack:** TanStack Start (React 19, Vite), Tailwind CSS v4, Supabase Postgres, Sarvam AI, Vitest.

| Product | What it does |
|---|---|
| **Svara** | Multilingual voice check-ins (web or phone call) that turn into structured topic cards. |
| **Milan** | Appointment scheduling, in-person or online (direct 1-on-1 video call). |
| **Lekha** | Listens during or after an appointment and drafts a structured clinical document for the clinician to edit and approve. |
| **Sutra** | An assistant that answers questions only from the baby's own records, with clickable sources. |
| **Taal** | Shows which families are active, overdue or unresponsive with their check-ins and visits. |

## 7. Environment variables

Public values for the demo project are already in `.env`. Secrets go in `.env.local`, which git ignores.

| Variable | Needed for | Required |
|---|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Signing in and loading any data (server only) | Yes, to use the app |
| `SARVAM_API_KEY` | Svara voice check-ins, Lekha drafts, Sutra answers, read aloud | Yes, for the AI features |
| `SARVAM_MODELS_API_KEY` | A separate key for speech and language models | No (falls back to `SARVAM_API_KEY`) |
| `SARVAM_APP_ID` | Which published Svara voice agent to call | No |
| `SARVAM_LLM_MODEL` | Which language model writes summaries | No |
| `SVARA_TOOL_KEY` | Shared key the voice agent must send to the tool endpoints | No |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_PROJECT_ID` | Which database project to use | Already set in `.env` |
| `PORT` | Port for `./start.sh` | No (8080) |

To use your own database instead, create a Supabase project, apply `supabase/migrations/` in order, and put its address and keys in `.env.local`.

## 8. Performance: check-in under 2 minutes

Every daily Svara check-in is limited to **5 questions**: a follow-up on anything worrying from last time, vaccination when it is due, the day's key Care Plan topics, one question on a noted condition, one safety check that covers every danger sign, and a final "anything else?". Vaccination, the safety check and the final question are never dropped.

| What | Result | How it is checked |
|---|---|---|
| Questions per check-in | At most 5 on all 42 days, with or without conditions | `npm run test:perf` |
| Everything Svara says in the longest check-in (greeting, agenda, all questions) | 84 seconds at a calm 130 words a minute, leaving at least 36 seconds for answers | `npm run test:perf` |
| App time from finished conversation to a triaged Health Card in the nurse's queue | Under 50 ms measured; the test fails above 1 second | `npm run test:perf` |

What these numbers do not include: the caregiver's own speaking pace and the AI service's response time, which only a live call shows. To time real calls, run this in the database:

```sql
select channel, round(extract(epoch from (completed_at - started_at))) as seconds
from checkin_sessions
where channel = 'phone' and completed_at is not null
order by completed_at desc limit 20;
```
