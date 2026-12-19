# Roadmap

## Current request: appointment dismissal and emergency calls
- [x] Remember popup dismissal per caregiver in page memory across section navigation, resetting on reload
- [x] Configure VJ Hospital’s listed main number as demo Hospital / Care Team / After-hours fallback and ambulance 108
- [x] Label emergency menu call icons accessibly
- [x] Browser checked Got it, close icon, Open Milan, section navigation and refresh; all eight emergency phone links checked; 182 tests pass, build OK, review clean

## Current request: demo data, reminders, Svara language, doctor appointments, softer cards
- [x] Demo data: 12 babies (oldest day 26 on 19 Dec, 4 per doctor), 147 check-ins with 33 scenarios, 37 appointments with 20 documents, weights for every chart, Taal variety, Sutra chats, staff activity
- [x] Two test doctors hidden from the doctor login
- [x] Reminders in the bell for caregivers, nurses and doctors, plus a once-per-sign-in reminder message
- [x] Svara starts in the chosen language (web session checked: Sarvam accepted Hindi and the Hindi greeting)
- [x] Doctors can schedule in Milan (checked as Dr. Kavya Krishnan; a doctor with no babies now sees why the button is off)
- [x] Softer, slightly glassy green / yellow / red cards
- [x] Tests (159 pass), code review (1 low finding fixed), on-screen checks
- [ ] Hear a real Svara call start in a non-English language on web and on the phone — needs a person on the call
- [ ] Native-speaker check of the translated opening greeting in the ten Indian languages
- [ ] Demo babies age one day every day: the oldest passes day 30 on 24 Dec; birth dates need moving forward before a later demo

## Current request: nurse follow-up button, appointment pop-up, doctor tabs, more demo data
- [x] Nurse follow-up button: latest five families who missed a check-in or appointment, with Call, WhatsApp and Taal
- [x] Caregiver appointment pop-up for today and tomorrow, shown again on every page load
- [x] Doctor Care Updates: Priority and Review only
- [x] Demo data: 31 check-ins waiting for nurses (10 Priority, 13 Review, 8 Routine), 16 waiting for doctors, fuller growth charts, more Milan requests and Lekha visits
- [ ] Demo mobile numbers are invented: put a real number in a Care Plan before tapping Call or WhatsApp in a demo

## Waiting on real-world checks
- [ ] A real Svara conversation end to end (questions, category, chosen language) — needs a live call and the Sarvam agent published
- [ ] A full online visit between two people — needs two devices
- [ ] Neonatal clinician sign-off on question wording and triage thresholds; check weight reference values against the official WHO tables

## Current request: judges' performance, tests and setup requirements
- [x] Every check-in shortened to at most 5 questions (Rajeev's choice)
- [x] Tests: 253 pass; coverage 82.6% statements, 69.1% branches; `npm run test:coverage` fails below 60%
- [x] End-to-end test of the main flow (`npm run test:e2e`)
- [x] `./start.sh` (tried here), `Dockerfile`, `docker-compose.yml`, `.env.example`, README
- [ ] `docker compose up --build` has not been run: Docker is not available in the build workspace, so try it once on a laptop
- [ ] Time a real Svara call with the shorter question list: the under-2-minutes result needs a live call
- [ ] Neonatal clinician sign-off on the combined safety-check question wording
