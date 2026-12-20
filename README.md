# Nayuva AI — Connected Newborn Care

**Team Baalak 2.0 · HackwithAditya**

🔗 **Live prototype:** https://health.nayuva.dev

Nayuva AI keeps newborn families and their hospital care team connected during the first 42 days after discharge. Parents speak with a voice assistant in their own language, and the care team receives structured, reviewable updates — every medical decision stays with a human clinician.

## How it works

1. The care team creates a **Care Plan** for a baby (topics to watch, check-in time, language).
2. The caregiver completes a daily voice check-in with **Svara** (on the website or by phone).
3. The conversation becomes a structured document the caregiver approves, then it reaches the care team's **Care Updates**, triaged as Priority / Review / Routine.
4. Visits are scheduled in **Milan**, documented by **Lekha**, explored with **Sutra**, and follow-through is tracked in **Taal**.

## Features

| Feature | What it does |
|---|---|
| **Svara** | Multilingual voice check-ins (web or phone call) that turn into structured topic cards. |
| **Milan** | Appointment scheduling, in-person or online (direct 1-on-1 video call). |
| **Lekha** | Listens during or after an appointment in any language and drafts a structured clinical document for the clinician to edit and approve. |
| **Sutra** | An assistant that answers questions only from the baby's own records, with clickable sources. |
| **Taal** | Shows which families are active, overdue or unresponsive with their check-ins and visits. |

## Tech stack

- TanStack Start (React 19, Vite 8), Tailwind CSS v4
- Sarvam AI — conversational voice agent, speech-to-text, text-to-speech, translation and language model
- Supabase (Postgres with row-level security on every table, realtime signalling for video visits)
- Vitest for unit, integration and end-to-end tests

## Run it with one command

Prerequisites: Git, plus **either** Docker **or** Node.js 22+.

```bash
git clone https://github.com/disciplinedxteam-web/NAYUVA-AI-V2.git
cd NAYUVA-AI-V2
```

| Way | Command | Then open |
|---|---|---|
| Docker | `docker compose up --build` | http://localhost:8080 |
| Start script (macOS, Linux, WSL) | `./start.sh` | http://localhost:8080 |

Both install everything themselves. `./start.sh` creates `.env.local` from `.env.example` on its first run; with Docker, copy it yourself (`cp .env.example .env.local`) before adding keys.

### Environment variables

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

Without the two required keys the pages still open, but sign-in and the AI features are switched off. The keys for the demo project are shared with judges privately and are never committed. To use your own database instead, create a Supabase project, apply `supabase/migrations/` in order, and put its address and keys in `.env.local`.

**The tests need no keys, no database and no network.**

### Demo logins

Made-up data only. Every demo password is `Nayuva@2026`.

| Role | Email | Opens |
|---|---|---|
| Parent | `lakshmi@nayuva.health` | Caregiver dashboard for baby Ananya Iyer |
| Nurse | `kavita@nayuva.health` | Care Updates (triage), Care Plan, Reports |
| Doctor | `dr.ananya@nayuva.health` | Escalated check-ins for her own babies |
| Hospital admin | `admin@nayuva.health` | Staff and audit log only, never patient records |

### Browser & Audio Verification

- **Recommended Browsers:** Google Chrome, Microsoft Edge, Brave (full Web Speech API & WebRTC support for Svara voice check-ins and Milan video visits).
- **Permissions:** Allow microphone access when testing Svara daily check-ins and Lekha clinical consultation listening.
- **Mobile Responsive:** Verified across desktop (1920x1080, 1440x900) and mobile viewports (iOS Safari, Android Chrome).

## Tests

| Command | What it runs |
|---|---|
| `npm test` | Every test (253 tests in 31 files, about 5 seconds) |
| `npm run test:coverage` | Every test plus the coverage table; **fails if coverage drops below 60%** |
| `npm run test:e2e` | The end-to-end walk through the main user flow |
| `npm run test:perf` | The check-in speed checks |
| `./start.sh test` or `docker compose run --rm tests` | Install, then `test:coverage`, with nothing set up beforehand |

### Coverage

Measured over the backend and logic: everything in `src/lib/` (rules, server functions, server helpers) and `src/routes/api/` (the endpoints outside services call). Three error-page files supplied by the hosting platform are left out.

| Statements | Branches | Functions | Lines |
|---|---|---|---|
| 82.6% | 69.1% | 83.4% | 89.7% |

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

### Clinical Safety & Privacy Principles

- **Zero Autonomous Prescriptions:** AI models (Svara, Sutra, Lekha) extract reported facts only; all diagnosis, triage validation, and care plan edits remain 100% human-authorized.
- **Zero Real Patient Data:** All demo profiles, medical histories, and phone numbers are synthetic test records.
- **Deterministic Triage Safety:** Emergency triggers (e.g., respiratory distress, hypothermia) evaluate on deterministic rule sets before any model inference.

The sign-in, role checks, input checks, triage rules, audit trail and report maths in this test are the app's own code. Four outside edges are replaced by in-memory stand-ins (`src/test/helpers/care-harness.ts`): the framework's request transport, the browser cookie jar, the database, and the Sarvam AI service. It does not drive a real browser or place a real call.

## Performance: check-in under 2 minutes

Every daily Svara check-in is limited to **5 questions**: a follow-up on anything worrying from last time, vaccination when it is due, the day's key Care Plan topics, one question on a noted condition, one safety check that covers every danger sign, and a final "anything else?". Vaccination, the safety check and the final question are never dropped.

| What | Result | How it is checked |
|---|---|---|
| Questions per check-in | At most 5 on all 42 days, with or without conditions | `npm run test:perf` |
| Everything Svara says in the longest check-in (greeting, agenda, all questions) | 84 seconds at a calm 130 words a minute, leaving at least 36 seconds for answers | `npm run test:perf` |
| App time from finished conversation to a triaged Health Card in the nurse's queue | Under 50 ms measured; the test fails above 1 second | `npm run test:perf` |

What these numbers do not include: the caregiver's own speaking pace and the AI service's response time, which only a live call shows. Two recorded phone calls made before the question list was shortened lasted 93 and 165 seconds. To time real calls, run this in the database:

```sql
select channel, round(extract(epoch from (completed_at - started_at))) as seconds
from checkin_sessions
where channel = 'phone' and completed_at is not null
order by completed_at desc limit 20;
```
