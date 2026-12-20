# Phase-2 commit history

Team code **HWA26-9SU6**. Phase 2 began on 18 Dec 2026 at 5:00 PM IST. This list is copied from git and can be reproduced with:

```bash
git log --since="2026-12-18 17:00:00 +0530" --date=format:"%d %b %H:%M" --format="%ad | %h | %s"
```

Times are in IST, newest first.

| When | Commit | Change |
|---|---|---|
| 20 Dec 12:05 | `5c137fb` | clarify container services and test runner profiles |
| 20 Dec 12:04 | `7a3df08` | document clinical safety and privacy architecture |
| 20 Dec 11:52 | `b6bb05a` | add offline test execution notes to env template |
| 20 Dec 11:50 | `c06303c` | add browser compatibility and audio verification notes |
| 20 Dec 09:31 | `36940ee` | Svara: urgent message now comforts the caregiver, says she is finding the nearest hospital for them and that the care team is informed |
| 20 Dec 09:21 | `581dc1c` | Svara: the question list also carries the safety rule |
| 20 Dec 09:20 | `52f481c` | Svara: treat 'cannot breathe' and a plea for urgent help as an emergency, decided by fixed words before any model call |
| 20 Dec 09:08 | `ec6b004` | Keep Svara's safety rule in every brief and check very short conversations for danger signs |
| 20 Dec 09:06 | `f55f041` | Svara passes every worry to the safety check, ends the call on a Priority sign and never loses a short emergency call |
| 20 Dec 08:30 | `49345b1` | Remove the temporary emergency test page and record the emergency flow rules |
| 20 Dec 08:25 | `817d680` | Added finding badge to checklist |
| 20 Dec 01:58 | `3f39924` | Shorten every Svara check-in to five questions; add end-to-end, workflow and speed tests with a 60% coverage gate; add one-command setup (start.sh, Docker) and README run steps |
| 20 Dec 00:46 | `2853bdb` | Limit read-aloud requests, drop unfinished translations on sign-out, and open a report only when it was generated |
| 20 Dec 00:44 | `a110c7c` | Translate cards, documents and product names, simplify nurse Reports with a month picker and graphical PDF, and add read aloud to documents |
| 19 Dec 23:32 | `8583b67` | Forget saved translations on sign-in and sign-out, and keep the guide open while its language menu is used |
| 19 Dec 23:31 | `7567e4d` | Add English, Telugu and Hindi language switch with live translation, and a five-step caregiver guide |
| 19 Dec 20:22 | `0db0bba` | Read every record for monthly reports so large hospitals are counted in full |
| 19 Dec 20:20 | `1c5316b` | Add nurse monthly outcome reports and toggles for admin Staff and Audit Logs |
| 19 Dec 20:18 | `0ea6831` | Implemented admin toggles |
| 19 Dec 18:40 | `a937b97` | Keep appointment reminders dismissed until refresh and enable demo emergency calls |
| 19 Dec 17:46 | `0cc1e66` | Added RBA & 403 protection |
| 19 Dec 17:32 | `15be1b0` | Added role-based 403/429 screen |
| 19 Dec 11:28 | `7da0344` | Keep visit reasons out of the WhatsApp follow-up message; doctor bell uses the doctor's two queue names |
| 19 Dec 11:27 | `c77454c` | Add nurse follow-up button for missed check-ins and visits, caregiver appointment pop-up, two-tab doctor Care Updates |
| 19 Dec 11:19 | `6f368a4` | Added nurse critical orb & tray |
| 19 Dec 09:43 | `50c4b88` | Add automatic reminders in the bell, start Svara in the chosen language, clearer doctor scheduling, softer triage cards and refreshed demo data notes |
| 19 Dec 09:41 | `1c393d5` | Progressed to findings |
| 19 Dec 09:24 | `b31f8a8` | Added in-app reminder sys. |
| 19 Dec 02:21 | `d983387` | Apply review fixes: Svara's question list always fits, weights are dated only when stated, unreadable answers never give a Routine card |
| 19 Dec 02:18 | `f1383ba` | Svara asks WHO-based questions with vaccination reminders, cards are categorised by fixed rules and coloured, and a WHO weight chart, language choice and Care Plan vaccination step are added |
| 19 Dec 02:18 | `7d7c3d9` | Implemented clinical KPI rules |
| 18 Dec 21:43 | `eff5cd8` | Fix the build, make admin sign-in work and apply review fixes for the four roles |
| 18 Dec 21:43 | `6e592bd` | Added headroom mode toggle |
| 18 Dec 21:41 | `20c6b4f` | Updated background agent role |
| 18 Dec 21:37 | `1a54793` | Add nurse, doctor and hospital admin roles with nurse triage, doctor assignment and an admin portal |
| 18 Dec 21:37 | `574f61e` | Built admin portal |
| 18 Dec 21:27 | `b660fd5` | Started staff & dashboard build |
