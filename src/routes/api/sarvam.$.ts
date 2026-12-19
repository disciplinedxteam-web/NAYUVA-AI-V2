import { createFileRoute } from '@tanstack/react-router';

// Server-side proxy for the Sarvam Web SDK signed-URL request. The API key never reaches the browser,
// and only an active caregiver demo session (HttpOnly cookie) can open a Svara voice session.
const ORG = '01a06c4c-1ad9-769a-9b30-14878bafef8a';
const WORKSPACE = '01a06c4c-1ae1-7d6f-a195-f7c92c3f2058';
// The voice agent App ID comes from the SARVAM_APP_ID secret so a cloned agent needs no code change.
const appId = () => process.env['SARVAM_APP_ID'] || 'Conversatio-1e149739-300e';

async function hash(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (x) => x.toString(16).padStart(2, '0')).join('');
}
function cookie(request: Request, name: string) {
  const m = (request.headers.get('cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m?.[1] ? decodeURIComponent(m[1]) : null;
}

export const Route = createFileRoute('/api/sarvam/$')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = cookie(request, 'nayuva_demo');
        if (!token) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
        const tokenHash = await hash(token);
        const { waitSeconds } = await import('@/lib/care-session.server'); const { LIMITS } = await import('@/lib/security');
        const wait = await waitSeconds(`voice-url:${tokenHash.slice(0, 32)}`, LIMITS.voiceTool);
        if (wait > 0) return Response.json({ error: 'Too many requests' }, { status: 429, headers: { 'Retry-After': String(wait) } });
        const { data: session } = await db.from('demo_sessions').select('role,caregiver_profile_id')
          .eq('token_hash', tokenHash).gt('expires_at', new Date().toISOString()).single();
        if (!session) return Response.json({ error: 'Unauthorized' }, { status: 401 });
        // Signed in, but not as the baby's own family: a role refusal, not a missing sign-in.
        if (session.role !== 'caregiver' || !session.caregiver_profile_id) return Response.json({ error: 'Only the baby\u2019s own family can start a Svara check-in.' }, { status: 403 });
        const url = new URL(request.url);
        const checkinId = url.pathname.split('/')[3];
        if (!checkinId || !/^[0-9a-f-]{36}$/i.test(checkinId)) return Response.json({error:'Start your scheduled check-in first.'},{status:403});
        const {data:checkin}=await db.from('checkin_sessions').select('id,baby_id,status,scheduled_for').eq('id',checkinId).eq('baby_id',session.caregiver_profile_id).single();
        if(!checkin || !['in_progress','incomplete'].includes(checkin.status) || !checkin.scheduled_for || new Date(checkin.scheduled_for).getTime()>Date.now())return Response.json({error:'This scheduled check-in is unavailable.'},{status:403});
        const key = process.env['SARVAM_API_KEY'];
        if (!key) return Response.json({ error: 'Voice agent not configured' }, { status: 500 });
        const upstream = new URL(`https://apps.sarvam.ai/api/app-runtime/orgs/${ORG}/workspaces/${WORKSPACE}/apps/${appId()}/url`);
        // Identity is always the authorized caregiver profile from the server session, never client input.
        upstream.searchParams.set('user_identifier', session.caregiver_profile_id);
        upstream.searchParams.set('user_identifier_type', 'custom');
        for (const p of ['interaction_type', 'version'])
          { const v = url.searchParams.get(p); if (v) upstream.searchParams.set(p, v); }
        const res = await fetch(upstream, { headers: { 'X-API-Key': key } });
        const body = await res.text();
        if (!res.ok) console.error('[sarvam] signed url failed', res.status);
        return new Response(body, { status: res.status, headers: { 'content-type': 'application/json' } });
      },
    },
  },
});
