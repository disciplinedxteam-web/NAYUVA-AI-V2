import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

/** Sarvam tool `submit_observation`: stores each confirmed caregiver answer against the live check-in. */
const schema = z.object({ check_in_id: z.string().uuid(), question_id: z.string().trim().min(1).max(80), answer: z.string().trim().min(1).max(3000), topic: z.string().max(80).optional() });
function unwrap(body: unknown): unknown {
  const o = (body ?? {}) as Record<string, unknown>;
  let p = o['payload'];
  if (typeof p === 'string') { try { p = JSON.parse(p); } catch { p = {}; } }
  return { ...o, ...((p ?? {}) as object) };
}

export const Route = createFileRoute('/api/public/sarvam-observations')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const required = process.env['SVARA_TOOL_KEY'];
        if (required && request.headers.get('x-api-key') !== required) return Response.json({ saved: false, error: 'unauthorized' }, { status: 401 });
        let body: unknown = {}; try { body = await request.json(); } catch { /* empty */ }
        const r = schema.safeParse(unwrap(body));
        if (!r.success) return Response.json({ saved: false, error: 'check_in_id, question_id and answer are required' }, { status: 400 });
        const { waitSeconds } = await import('@/lib/care-session.server'); const { LIMITS } = await import('@/lib/security');
        const wait = await waitSeconds(`voice-a:${r.data.check_in_id}`, LIMITS.voiceTool);
        if (wait > 0) return Response.json({ saved: false, error: 'too many requests' }, { status: 429, headers: { 'Retry-After': String(wait) } });
        const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
        const { data: s } = await db.from('checkin_sessions').select('id,baby_id,status,created_at').eq('id', r.data.check_in_id).maybeSingle();
        if (!s || s.status === 'submitted' || Date.now() - new Date(s.created_at).getTime() > 2 * 86400000) return Response.json({ saved: false, error: 'check-in not found' }, { status: 404 });
        // A tool call proves the caregiver answered: show the live state on screen.
        await db.from('checkin_sessions').update({ call_status: 'in_progress' }).eq('id', s.id).in('call_status', ['initiating', 'call_placed']);
        const { CONCERN_QUESTION_ID, calmToolNote, emergencyFlag, emergencyMessage, emergencyToolNote, storedEmergency } = await import('@/lib/emergency');
        const { data: q } = await db.from('question_bank').select('topic').eq('id', r.data.question_id).maybeSingle();
        // A worry the caregiver raised on their own, outside the day's questions: always checked, and each one is kept.
        const concern = r.data.question_id === CONCERN_QUESTION_ID;
        const topic = concern ? 'Caregiver concerns' : q?.topic ?? r.data.topic ?? (r.data.question_id === 'q_final_concerns' ? 'concerns' : r.data.question_id.replace(/^topic_/, ''));
        let answer = r.data.answer;
        if (concern) { const { data: earlier } = await db.from('caregiver_responses').select('original_text').eq('session_id', s.id).eq('question_id', CONCERN_QUESTION_ID).maybeSingle(); const before = String(earlier?.original_text ?? '').trim(); if (before && !before.includes(answer)) answer = `${before} ${answer}`.slice(0, 3000); }
        // Idempotent per question: a repeated answer replaces the earlier one.
        await db.from('caregiver_responses').delete().eq('session_id', s.id).eq('question_id', r.data.question_id);
        const { error } = await db.from('caregiver_responses').insert({ session_id: s.id, baby_id: s.baby_id, question_id: r.data.question_id, topic, original_text: answer, confirmation_status: 'confirmed_in_call' });
        if (error) return Response.json({ saved: false, error: 'could not save' }, { status: 500 });
        // Emergency check on everything answered so far. It is capped so a slow check never stalls the call;
        // the finished call is checked against the same rules again.
        try {
          const { screenSvaraLines, sendEmergencyCard } = await import('@/lib/care.functions');
          const { data: full } = await db.from('checkin_sessions').select('id,baby_id,plan_snapshot,summary').eq('id', s.id).maybeSingle();
          const { data: said } = await db.from('caregiver_responses').select('topic,question_id,original_text').eq('session_id', s.id).order('created_at');
          const lines = (said ?? []).filter((a) => a.original_text).flatMap((a) => [{ role: 'bot', content: `[${a.topic}]` }, { role: 'user', content: String(a.original_text) }]);
          // A bare yes or no carries nothing to check, so it is not worth a pause in the call.
          const worthChecking = concern || /\d/.test(r.data.answer) || r.data.answer.split(/\s+/).length >= 3;
          if (full && lines.length && (worthChecking || storedEmergency(full.summary).length)) {
            let reasons = storedEmergency(full.summary);
            if (!reasons.length) reasons = await Promise.race([screenSvaraLines(lines, full.plan_snapshot), new Promise<string[]>((done) => setTimeout(() => done([]), 3500))]);
            if (reasons.length) {
              const summary = { ...((full.summary ?? {}) as Record<string, unknown>), emergency: emergencyFlag(reasons) };
              await db.from('checkin_sessions').update({ summary: summary as never }).eq('id', s.id);
              // The nurse is alerted now, from the answers given so far, without waiting for the call to end.
              await sendEmergencyCard(db, { ...full, summary }, lines, reasons, null, true);
              // No name in this reply: the tool is reachable with only the check-in id.
              return Response.json({ saved: true, status: 'saved', emergency: true, end_call: true, say_to_caregiver: emergencyMessage('', 'phone'), urgency_note: emergencyToolNote('') });
            }
          }
        } catch (e) { console.error('emergency check failed', e instanceof Error ? e.message : 'unknown'); }
        return Response.json({ saved: true, status: 'saved', urgency_note: calmToolNote });
      },
    },
  },
});
