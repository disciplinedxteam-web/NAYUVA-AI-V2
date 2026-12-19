# Care workflow invariants

- Lekha eligibility and eight-topic coverage are browser-safe deterministic domain rules; server handlers independently enforce eligibility and human approval because UI access is not authorization.
- Lekha recognized segments, editable notes, generated drafts and approved cards stay distinct in locked capture tables; revision checks prevent silent concurrent overwrites and the approval transaction is idempotent.
- The standalone appointment scheduler is shared by Milan and Lekha quick actions to avoid circular workspace imports.
- Lekha live capture records room audio with no on-screen transcript or checklist (the checklist is after-visit only); speaker understanding happens when the document is generated, and quick actions open in the shared right-edge SidePanel (consult-tools), which reserves its width on the page through a body attribute so the main screen reflows instead of being covered. Lekha has no appointment time window — any non-cancelled in-person visit can be documented; online visits are native 1-on-1 WebRTC (Realtime broadcast signaling on a server-issued channel); each participant transcribes only its own mic via Sarvam, so speaker labels come from the server role.
- Taal uses persisted operational completion counts, not clinical risk or inferred attendance; its dialog can filter the supplied fortnight without changing the classification window.- Care cards show at most three metadata tags and never consultation content; documents are reached only via the shared DocumentActions (view/download/share the generated PDF), so card face and record cannot drift.
- Generated documents open in one shared viewer (LekhaDocument) with a top toolbar; review actions (Edit, Approve) appear only when an approve handler is passed, so history views stay read-only. Section tutorial pills float top-centre of the dashboard main area and never shift content.
- Below 768px the dashboard sidebar becomes a slide-out drawer opened from a menu button and closed on navigation; desktop sidebar rules stay untouched.
- Deleting a Care Plan is care-team only and removes every baby-linked row child-first in one server action, so no orphaned card, visit, Lekha or Sutra record survives.
- Sutra may cite only document records (Svara check-in cards and appointment summaries), enforced server-side; a card is one row, so reviewed and unreviewed states never duplicate.
- Dashboards use the multi-section sidebar layout (Care Team: Home, Care Updates, Milan, Lekha, Sutra, Care Plan, Taal; Caregiver: Home, Svara, Milan, Sutra, Emergency); the chat-first Converse view is retired for this track.
- Sutra books appointments only through the interactive card and `sutraSchedule` (deterministic intent detection adds the card; the model never books), reusing the same appointment insert as manual scheduling.

- "Ask Sutra" hands a record to Sutra through a window event: from History it waits as a draft attachment; from a Svara card in chat (Care Team) it carries a fixed question that Sutra sends once it is idle.
- Profile photos are shared presentation only, stored in facility settings (team photo plus one per caregiver profile) and filtered per role on read, so each side sees only the photos relevant to them.


- Reset care-data and thread caches before displaying a newly opened demo session, preventing the previous caregiver’s cached settings from flashing.
- Bell reminders (check-in due/missed, appointment tomorrow/missed, reschedule requests, doctor escalations) are derived in the browser-safe reminders module from data the role already loads, never stored, so they cannot go stale or leak; seen state is per profile in the browser.
- Svara's starting language reaches the agent three ways (translated opening line, Sarvam initial-language override on web and phone, language rule in the brief) because the published agent only accepts registered variables; a rejected override must never block the call.
- The nurse follow-up list (families who missed a check-in or visit) and the caregiver appointment pop-up are derived in the reminders module like the bell; the pop-up's dismissal is deliberately not stored, and doctor queues come from `doctorQueue` so a doctor never has a Routine queue.
