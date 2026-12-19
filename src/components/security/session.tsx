// Sign-in state for pages: which dashboard belongs to a role, the page guard, the "already signed in" jump and sign out.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LoadingScreen } from '@/components/loading-screen';
import { getSession, requireArea, signOut } from '@/lib/care.functions';
import { clearLiveTranslations } from '@/lib/live-translate';
import { allowedIn, readSecurity, type AccountKind, type Area } from '@/lib/security';

/** Opens the dashboard that belongs to a role. */
export function useGoHome() {
  const navigate = useNavigate();
  return (kind: AccountKind, replace = false) => kind === 'parent' ? navigate({ to: '/caregiver/$section', params: { section: 'home' }, replace })
    : kind === 'admin' ? navigate({ to: '/admin/$section', params: { section: 'home' }, replace })
    : navigate({ to: kind === 'doctor' ? '/doctor/$section' : '/nurse/$section', params: { section: 'home' }, replace });
}
/** Opens the login page for an area. */
export function useGoLogin() {
  const navigate = useNavigate();
  return (area: Area) => area === 'parent' ? navigate({ to: '/caregiver-entry', replace: true }) : area === 'staff' ? navigate({ to: '/staff', replace: true }) : navigate({ to: '/staff/$role', params: { role: area }, replace: true });
}

/** Shows a dashboard only after the server confirms the signed-in role belongs there. Nobody signed in goes to the login; a wrong role gets the 403 notice. */
export function AreaGuard({ area, children }: { area: Area; children: ReactNode }) {
  const check = useServerFn(requireArea); const goLogin = useGoLogin();
  const q = useQuery({ queryKey: ['area-guard', area], queryFn: () => check({ data: { area } }), retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
  const status = q.isError ? readSecurity(q.error)?.status : undefined;
  useEffect(() => { if (status === 401) void goLogin(area); }, [status, area]);
  if (q.isSuccess) return <>{children}</>;
  // 403 and 429 are shown by the full-screen security notice, which also takes the person back.
  if (status === 401 || status === 403 || status === 429) return <main className="page-shell guard-wait" aria-busy="true" />;
  if (q.isError) return <main className="page-shell guard-wait"><div role="alert"><h1>We could not check your sign-in</h1><p>Please try again.</p><Button onClick={() => void q.refetch()}>Try again</Button></div></main>;
  return <LoadingScreen progress={30} message="Checking your sign-in…" />;
}

/** On a login page: someone already signed in is taken straight to their own dashboard, or shown the 403 notice if this login is for another role. */
export function useSessionJump(area: Area) {
  const read = useServerFn(getSession), check = useServerFn(requireArea), goHome = useGoHome();
  const q = useQuery({ queryKey: ['session'], queryFn: () => read(), retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
  const done = useRef('');
  useEffect(() => {
    const s = q.data; if (!s?.signedIn || done.current === area) return; done.current = area;
    if (allowedIn(s.kind, area)) void goHome(s.kind, true);
    // The server refuses with a real 403; the security notice shows it and returns the person to their dashboard.
    else void check({ data: { area } }).catch(() => undefined);
  }, [q.data, area]);
  return { checking: q.isPending, signedIn: !!q.data?.signedIn };
}

/** Ends the session on the server, forgets everything loaded for that person and returns to the website. */
export function useSignOut() {
  const end = useServerFn(signOut), qc = useQueryClient(), navigate = useNavigate(); const [busy, setBusy] = useState(false);
  const run = async () => { if (busy) return; setBusy(true); try { await end(); } catch { /* the session is cleared on the next sign-in either way */ } qc.clear(); clearLiveTranslations(); await navigate({ to: '/' }); };
  return { run, busy };
}
export function SignOutButton({ menu = false }: { menu?: boolean }) {
  const { run, busy } = useSignOut();
  return <Button variant={menu ? 'ghost' : 'outline'} type="button" {...(menu ? { role: 'menuitem' } : {})} disabled={busy} onClick={() => void run()}><LogOut />{busy ? 'Signing out…' : 'Sign out'}</Button>;
}
