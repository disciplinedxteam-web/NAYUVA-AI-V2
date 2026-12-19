// The one login card used by every role: email and password, with demo profiles that fill both fields in view.
import { useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Eye, EyeOff, Gauge, Search, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import logo from '@/assets/nayuva-logo.png.asset.json';
import { BrandWordmark } from '@/components/brand-wordmark';
import { securityProbe, signIn } from '@/lib/care.functions';
import { DEMO_PASSWORD, LIMITS, errorText, readSecurity, signInSchema, type Area } from '@/lib/security';
import { useGoHome, useSessionJump } from './session';
import { LanguageMenu } from '@/components/language-provider';
import { resetGuide } from '@/lib/onboarding';
import { clearLiveTranslations } from '@/lib/live-translate';

export type DemoProfile = { id: string; name: string; detail: string; email: string; photo?: string | undefined };
export function LoginCard({ area, eyebrow, title, intro, profileLabel, searchHint, profiles, loading, failed, story, back }: { area: Area; eyebrow: string; title: string; intro: string; profileLabel: string; searchHint: string; profiles: DemoProfile[]; loading: boolean; failed: boolean; story: ReactNode; back: ReactNode }) {
  const enter = useServerFn(signIn), probe = useServerFn(securityProbe), goHome = useGoHome(), qc = useQueryClient();
  const jump = useSessionJump(area);
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [show, setShow] = useState(false), [selected, setSelected] = useState(''), [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [testing, setTesting] = useState('');
  const profile = profiles.find(p => p.id === selected);
  const shown = profiles.filter(p => `${p.name} ${p.detail} ${p.email}`.toLowerCase().includes(search.toLowerCase()));
  // Choosing a demo profile only fills the two fields, in view; signing in still goes through the same password check.
  const fill = (p: DemoProfile) => { setSelected(p.id); setEmail(p.email); setPassword(DEMO_PASSWORD); setShow(true); setError(''); };
  async function submit() {
    if (busy) return; const input = signInSchema.safeParse({ email, password });
    if (!input.success) { setError(input.error.issues[0]?.message ?? 'Enter your email and password.'); return; }
    setBusy(true); setError('');
    try {
      const r = await enter({ data: input.data });
      // A new session must never show the previous person's cached records.
      qc.clear(); resetGuide(); clearLiveTranslations(); await goHome(r.kind);
    } catch (e) { const status = readSecurity(e)?.status; setError(status === 429 ? '' : status ? errorText(e, 'Unable to sign in.') : 'Unable to sign in. Please try again.'); setBusy(false); }
  }
  // Sends quick requests until the server answers 429; the security notice then shows the wait.
  async function testLimit() {
    if (testing) return;
    try { for (let n = 1; n <= LIMITS.probe.limit + 3; n++) { setTesting(`Sending quick request ${n}…`); await probe(); } setTesting(''); }
    catch (e) { setTesting(''); if (readSecurity(e)?.status !== 429) setError('The test could not run. Please try again.'); }
  }
  const off = busy || jump.signedIn;
  return <main className="caregiver-entry page-shell">
    {back}
    <div className="entry-language"><LanguageMenu /></div>
    <section className="entry-access-card" aria-label={`${eyebrow} sign-in`}>
      <form className="entry-selection" noValidate onSubmit={e => { e.preventDefault(); void submit(); }}>
        <Link to="/" className="entry-logo-square brand-spin" aria-label="Nayuva AI home"><img src={logo.url} alt="Nayuva AI logo" /></Link>
        <div className="entry-intro"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{intro}</p></div>
        <div className="entry-profile-field"><label id="demo-profile-label">{profileLabel}</label>
          <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="outline" className="entry-profile-trigger" aria-labelledby="demo-profile-label" disabled={off || loading}>{profile?.photo ? <img className="entry-trigger-photo" src={profile.photo} alt="" /> : <UserRound />}<span>{profile ? <><strong>{profile.name}</strong><small>{profile.detail}</small></> : loading ? 'Loading demo profiles…' : 'Pick a demo profile to fill the login'}</span><ChevronDown /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start" sideOffset={8} className="entry-profile-menu">
              <div className="entry-profile-search" onKeyDown={e => e.stopPropagation()}><Search aria-hidden="true" /><Input autoFocus aria-label="Search demo profiles" placeholder={searchHint} value={search} onChange={e => setSearch(e.target.value)} /></div>
              <div className="entry-profile-results">{shown.map(p => <DropdownMenuItem key={p.id} className="entry-profile-option" onSelect={() => fill(p)}>{p.photo ? <img className="entry-profile-initial entry-profile-photo" src={p.photo} alt="" /> : <span className="entry-profile-initial">{p.name.replace(/^Dr\.\s*/, '').charAt(0)}</span>}<span><strong>{p.name}</strong><small>{p.detail} · {p.email}</small></span>{selected === p.id && <Check />}</DropdownMenuItem>)}{!shown.length && <p>No matching profiles.</p>}</div>
            </DropdownMenuContent></DropdownMenu>
        </div>
        <div className="entry-fields">
          <div className="entry-field"><label htmlFor="login-email">Email</label><Input id="login-email" type="email" name="email" autoComplete="username" inputMode="email" placeholder="name@nayuva.health" value={email} maxLength={200} disabled={off} onChange={e => { setEmail(e.target.value); setSelected(''); }} /></div>
          <div className="entry-field"><label htmlFor="login-password">Password</label><span className="entry-password"><Input id="login-password" type={show ? 'text' : 'password'} name="password" autoComplete="current-password" placeholder="Your password" value={password} maxLength={200} disabled={off} onChange={e => setPassword(e.target.value)} /><Button type="button" variant="ghost" size="icon" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(v => !v)}>{show ? <EyeOff /> : <Eye />}</Button></span></div>
        </div>
        {(error || failed) && <p role="alert" className="entry-error">{error || 'Demo profiles could not be loaded. You can still type an email and password.'}</p>}
        <Button type="submit" className="entry-continue" disabled={off}>{busy ? 'Signing in…' : jump.signedIn ? 'Opening your dashboard…' : 'Sign in'}<ArrowRight /></Button>
        <p className="entry-access-note">Demo accounts with made-up data · every demo password is <strong>{DEMO_PASSWORD}</strong> · passwords are stored only as a hash</p>
        <button type="button" className="entry-limit-test" disabled={!!testing || off} onClick={() => void testLimit()}><Gauge aria-hidden="true" />{testing || 'Test the request limit (HTTP 429)'}</button>
      </form>
      <aside className="entry-story"><span className="entry-story-label">Connected care. Beyond discharge.</span>{story}<div className="entry-signature"><span className="entry-logo-square brand-spin"><img src={logo.url} alt="" /></span><span><strong><BrandWordmark /></strong><small>Developer</small></span></div></aside>
    </section>
  </main>;
}
export function BackLink({ to, children }: { to: '/' | '/staff'; children: ReactNode }) {
  return <Button asChild variant="ghost" className="entry-back"><Link to={to}><ArrowLeft />{children}</Link></Button>;
}
