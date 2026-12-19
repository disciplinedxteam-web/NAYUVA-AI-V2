import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, Check, ClipboardList, Clock, FileText, Home, Menu, Phone, Plus, ScrollText, ShieldCheck, Stethoscope, HeartPulse, Users, Activity, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GlassToggle } from '@/components/ui/glass-toggle';
import { SearchToggle } from '@/components/ui/search-toggle';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { LoadingScreen } from '@/components/loading-screen';
import { BrandWordmark } from '@/components/brand-wordmark';
import { WorkspaceHeading } from '@/components/care/workspace-heading';
import { HaloNotification } from '@/components/care/halo-notification';
import { ProfileMenu } from '@/components/care/dashboard';
import { LanguageMenu } from '@/components/language-provider';
import { createStaff, getAdminData } from '@/lib/care.functions';
import { errorText, readSecurity } from '@/lib/security';
import logo from '@/assets/nayuva-logo.png.asset.json';
import flower from '@/assets/flower-pink-left.png';
import flowerRight from '@/assets/flower-pink-right.png';

// The admin looks after doctors and nurses only: this portal never loads baby or caregiver records.
export const adminSections = [
  { key: 'home', name: 'Home', Icon: Home },
  { key: 'doctors', name: 'Doctor Analytics', Icon: Stethoscope },
  { key: 'nurses', name: 'Nurse Analytics', Icon: HeartPulse },
  { key: 'staff', name: 'Staff', Icon: Users },
  { key: 'audit', name: 'Audit Logs', Icon: ScrollText },
] as const;
export type AdminSection = (typeof adminSections)[number]['key'];
type Data = Awaited<ReturnType<typeof getAdminData>>;
type Doctor = Data['doctors'][number]; type Nurse = Data['nurses'][number]; type Entry = Data['audit'][number];

const tz = 'Asia/Kolkata';
const fmt = (d: string) => new Date(d).toLocaleString('en-IN', { timeZone: tz, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtDay = (d: string) => new Date(d).toLocaleDateString('en-IN', { timeZone: tz, day: 'numeric', month: 'short', year: 'numeric' });
const initial = (name: string) => name.replace(/^Dr\.\s*/, '').charAt(0).toUpperCase();
const tone = (status: string) => ['On track', 'Active'].includes(status) ? 'active' : ['Behind', 'Quiet'].includes(status) ? 'overdue' : ['Needs attention', 'Inactive'].includes(status) ? 'unresponsive' : 'not-yet-due';
const tel = (phone: string) => phone.replace(/[^\d+]/g, '');
const sessionGone = (e: unknown) => readSecurity(e)?.status === 401;
const roleName = (role: string) => role === 'doctor' ? 'Doctor' : role === 'nurse' ? 'Nurse' : role === 'admin' ? 'Admin' : 'Visitor';

export function AdminDashboard({ section }: { section: AdminSection }) {
  const get = useServerFn(getAdminData); const navigate = useNavigate();
  const q = useQuery({ queryKey: ['admin-data'], queryFn: get, refetchInterval: 15000, retry: false });
  const [navOpen, setNavOpen] = useState(false); useEffect(() => setNavOpen(false), [section]);
  // Without an admin session the server refuses; send the visitor to the admin login instead of showing an error.
  useEffect(() => { if (q.isError && sessionGone(q.error)) void navigate({ to: '/staff/$role', params: { role: 'admin' } }); }, [q.isError, q.error, navigate]);
  const data = q.data; const active = adminSections.find(s => s.key === section);
  return <main className={`dashboard-shell page-shell sidebar-collapsed admin-shell ${navOpen ? 'nav-open' : ''}`}>
    <div className="mobile-topbar"><Button variant="ghost" size="icon" className="mobile-menu-btn" aria-label="Open menu" aria-expanded={navOpen} onClick={() => setNavOpen(true)}><Menu /></Button><Link to="/" className="mobile-brand"><img src={logo.url} alt="Nayuva AI logo" /><BrandWordmark /></Link></div>
    {navOpen && <button type="button" className="mobile-nav-scrim" aria-label="Close menu" onClick={() => setNavOpen(false)} />}
    <img className="dashboard-flower dashboard-flower-left animate-sway" src={flower} alt="" /><img className="dashboard-flower dashboard-flower-right animate-sway" src={flowerRight} alt="" />
    <aside className="dashboard-sidebar"><Link to="/" className="dashboard-brand"><img src={logo.url} alt="Nayuva AI logo" /><BrandWordmark /></Link>
      <nav aria-label="Admin navigation">{adminSections.map(s => <Button asChild key={s.key} variant="ghost" className={`dashboard-nav ${s.key === section ? 'active' : ''}`} title={s.name}><Link to="/admin/$section" params={{ section: s.key }} onClick={() => setNavOpen(false)}><s.Icon /><span>{s.name}</span></Link></Button>)}
        {active && section !== 'home' && <div className="sidebar-context"><span>{active.name}</span><small>{section === 'doctors' ? 'Escalations · Visits · Documents' : section === 'nurses' ? 'Triage · Care Plans · Appointments' : section === 'staff' ? 'Doctors · Nurses' : 'Doctors · Nurses'}</small></div>}</nav>
      <ProfileMenu role="admin" label="Hospital Admin" name={data?.me?.name ?? 'Hospital Admin'} />
    </aside>
    <div className="dashboard-main"><div className="dashboard-utilities"><LanguageMenu /></div><div className="dashboard-content">
      {q.isError && !sessionGone(q.error) ? <div role="alert"><h1>Unable to load the admin portal</h1><p className="text-muted-foreground my-4">Please try again.</p><Button onClick={() => void q.refetch()}>Try again</Button></div>
        : !data ? <LoadingScreen progress={q.isFetching ? 60 : 90} message="Opening the admin portal…" />
        : section === 'home' ? <AdminHome data={data} />
        : section === 'doctors' ? <DoctorAnalytics data={data} />
        : section === 'nurses' ? <NurseAnalytics data={data} />
        : section === 'staff' ? <StaffDirectory data={data} />
        : <AuditLogs data={data} />}
    </div></div>
  </main>;
}

function Stat({ label, value, hint, Icon, to }: { label: string; value: ReactNode; hint: string; Icon: typeof Home; to: AdminSection }) {
  return <Link to="/admin/$section" params={{ section: to }} className="admin-stat"><span className="admin-stat-label"><Icon aria-hidden="true" />{label}</span><strong>{value}</strong><small>{hint}</small></Link>;
}
function ActivityList({ entries, empty }: { entries: Entry[]; empty: string }) {
  if (!entries.length) return <p className="care-empty">{empty}</p>;
  return <ul className="admin-activity">{entries.map(e => <li key={e.id}><span className="patient-initial">{initial(e.staff_name)}</span><div><strong>{e.staff_name} <em>{roleName(e.staff_role)}</em></strong><p>{e.detail || e.action}</p></div><time dateTime={e.created_at}>{fmt(e.created_at)}</time></li>)}</ul>;
}

function AdminHome({ data }: { data: Data }) {
  const t = data.totals; const behind = data.doctors.filter(d => d.waiting > 0).sort((a, b) => b.waiting - a.waiting);
  const quiet = data.nurses.filter(n => n.status !== 'Active');
  return <>
    <WorkspaceHeading title="Home" description="Your doctors and nurses at a glance. Patient and caregiver records are not shown here." />
    <div className="admin-stats">
      <Stat to="doctors" Icon={Stethoscope} label="Doctors" value={t.doctors} hint={`${data.doctors.filter(d => d.status === 'On track').length} on track with escalations`} />
      <Stat to="nurses" Icon={HeartPulse} label="Nurses" value={t.nurses} hint={`${data.nurses.filter(n => n.status === 'Active').length} active in the last 3 days`} />
      <Stat to="nurses" Icon={ClipboardList} label="Waiting for nurse triage" value={t.awaitingTriage} hint={`${t.triaged} check-ins triaged so far`} />
      <Stat to="doctors" Icon={Activity} label="Waiting for a doctor" value={t.awaitingDoctor} hint="Escalated check-ins not yet reviewed" />
      <Stat to="audit" Icon={Clock} label="Staff actions today" value={t.actionsToday} hint={`${t.actionsWeek} in the last 7 days`} />
    </div>
    <div className="admin-panels">
      <section className="taal-surface admin-panel"><header className="taal-surface-head"><div><h2>Needs your attention</h2><p>Staff with work waiting on them</p></div></header>
        <ul className="admin-attention">
          {behind.map(d => <li key={d.id}><span className="patient-initial">{initial(d.name)}</span><div><strong>{d.name}</strong><p>{d.waiting} escalated check-in{d.waiting === 1 ? '' : 's'} waiting for review</p></div><span className={`taal-status status-${tone(d.status)}`}>{d.status}</span></li>)}
          {quiet.map(n => <li key={n.id}><span className="patient-initial">{initial(n.name)}</span><div><strong>{n.name}</strong><p>{n.lastActive ? `Last active ${fmt(n.lastActive)}` : 'No activity recorded yet'}</p></div><span className={`taal-status status-${tone(n.status)}`}>{n.status}</span></li>)}
          {!behind.length && !quiet.length && <li className="admin-clear"><Check aria-hidden="true" />Every doctor and nurse is up to date.</li>}
        </ul>
        <footer className="taal-surface-foot"><Link to="/admin/$section" params={{ section: 'doctors' }}>Doctor Analytics<ArrowRight aria-hidden="true" /></Link><Link to="/admin/$section" params={{ section: 'nurses' }}>Nurse Analytics<ArrowRight aria-hidden="true" /></Link></footer>
      </section>
      <section className="taal-surface admin-panel"><header className="taal-surface-head"><div><h2>Recent staff activity</h2><p>Latest actions by doctors and nurses</p></div></header>
        <ActivityList entries={data.audit.slice(0, 6)} empty="No staff activity yet." />
        <footer className="taal-surface-foot"><Link to="/admin/$section" params={{ section: 'audit' }}>Open Audit Logs<ArrowRight aria-hidden="true" /></Link><Link to="/admin/$section" params={{ section: 'staff' }}>Manage staff<ArrowRight aria-hidden="true" /></Link></footer>
      </section>
    </div>
  </>;
}

function Identity({ name, title, status }: { name: string; title: string; status: string }) {
  return <div className="taal-identity"><span className="patient-initial">{initial(name)}</span><div><strong className="taal-name">{name}</strong><small>{title}</small><span className={`taal-status status-${tone(status)}`}>{status}</span></div></div>;
}
function RowActions({ name, phone, onOpen }: { name: string; phone: string; onOpen: () => void }) {
  return <div className="taal-actions"><Button size="icon-sm" variant="ghost" aria-label={`Activity details for ${name}`} title="View activity details" onClick={onOpen}><ArrowUpRight /></Button>{phone && <div className="taal-row-actions"><Button asChild variant="outline" size="icon-sm"><a href={`tel:${tel(phone)}`} aria-label={`Call ${name}`} title={`Call · ${phone}`}><Phone /></a></Button></div>}</div>;
}
function useRoster<T extends { name: string; title: string; status: string }>(rows: T[], statuses: string[]) {
  const [tab, setTab] = useState('All'), [search, setSearch] = useState('');
  const options = ['All', ...statuses].map(key => ({ key, label: key, count: key === 'All' ? rows.length : rows.filter(r => r.status === key).length }));
  const filtered = rows.filter(r => (tab === 'All' || r.status === tab) && `${r.name} ${r.title}`.toLowerCase().includes(search.toLowerCase()));
  return { tab, setTab, search, setSearch, options, filtered };
}

function DoctorAnalytics({ data }: { data: Data }) {
  const r = useRoster(data.doctors, ['On track', 'Behind', 'Needs attention', 'No escalations yet']); const [selected, setSelected] = useState(''); const doctor = data.doctors.find(d => d.id === selected);
  return <>
    <WorkspaceHeading title="Doctor Analytics" description="How each doctor is keeping up with escalated check-ins, visits and documents." />
    <div className="ws-bar"><SearchToggle label="Search doctors" placeholder="Search doctor" value={r.search} onChange={r.setSearch}><GlassToggle label="Doctor status" value={r.tab} onChange={r.setTab} options={r.options} /></SearchToggle></div>
    <div className="taal-surface"><div className="taal-table-wrap"><table className="taal-table"><thead><tr><th>Doctor</th><th>Assigned babies</th><th>Escalations reviewed</th><th>Visits completed</th><th>Review rate</th><th>Last active</th><th>Actions</th></tr></thead>
      <tbody>{r.filtered.map(d => <tr key={d.id}><td><Identity name={d.name} title={d.title} status={d.status} /></td>
        <td><strong>{d.assigned}</strong><small>Assigned by nurses</small></td>
        <td><strong>{d.reviewed}<span className="taal-denom"> / {d.escalations}</span></strong><small>{d.waiting} waiting</small></td>
        <td><strong>{d.visits}</strong><small>{d.documents} documented</small></td>
        <td><strong>{d.rate === null ? '—' : `${d.rate}%`}</strong><span className={`taal-bar status-${tone(d.status)}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={d.rate ?? 0} aria-label={`Review rate for ${d.name}`}><i style={{ width: `${d.rate ?? 0}%` }} /></span></td>
        <td className="taal-reason"><p>{d.lastActive ? fmt(d.lastActive) : 'No activity yet'}</p><small>{d.actions14} actions in 14 days</small></td>
        <td><RowActions name={d.name} phone={d.phone} onOpen={() => setSelected(d.id)} /></td></tr>)}</tbody></table></div>
      {!r.filtered.length && <p className="care-empty">No doctors in this category.</p>}
      <footer className="taal-surface-foot">On track ≥80% of escalations reviewed · Behind 50–79% · Needs attention &lt;50% · Staff activity only, no patient details</footer></div>
    <Dialog open={!!doctor} onOpenChange={open => { if (!open) setSelected(''); }}><DialogContent className="taal-detail-dialog">{doctor && <StaffDetails name={doctor.name} title={doctor.title} status={doctor.status} phone={doctor.phone} joined={doctor.created_at} entries={data.audit.filter(e => e.staff_id === doctor.id)} metrics={[
      { icon: Users, label: 'Assigned babies', value: doctor.assigned, hint: 'Assigned by nurses in the Care Plan' },
      { icon: Activity, label: 'Escalations reviewed', value: `${doctor.reviewed} / ${doctor.escalations}`, hint: `${doctor.waiting} waiting for review` },
      { icon: CalendarDays, label: 'Visits completed', value: doctor.visits, hint: `${doctor.documents} visit documents approved` },
      { icon: Check, label: 'Review rate', value: doctor.rate === null ? '—' : `${doctor.rate}%`, hint: 'Of escalated check-ins' }]} />}</DialogContent></Dialog>
  </>;
}

function NurseAnalytics({ data }: { data: Data }) {
  const r = useRoster(data.nurses, ['Active', 'Quiet', 'Inactive', 'No activity yet']); const [selected, setSelected] = useState(''); const nurse = data.nurses.find(n => n.id === selected);
  return <>
    <WorkspaceHeading title="Nurse Analytics" description="How each nurse is handling check-in triage, Care Plans and appointments." />
    <div className="ws-bar"><SearchToggle label="Search nurses" placeholder="Search nurse" value={r.search} onChange={r.setSearch}><GlassToggle label="Nurse status" value={r.tab} onChange={r.setTab} options={r.options} /></SearchToggle></div>
    <div className="taal-surface"><div className="taal-table-wrap"><table className="taal-table"><thead><tr><th>Nurse</th><th>Check-ins triaged</th><th>Marked safe</th><th>Escalated to doctor</th><th>Care Plans created</th><th>Share of triage</th><th>Last active</th><th>Actions</th></tr></thead>
      <tbody>{r.filtered.map(n => <tr key={n.id}><td><Identity name={n.name} title={n.title} status={n.status} /></td>
        <td><strong>{n.triaged}</strong><small>All time</small></td>
        <td><strong>{n.safe}</strong><small>Closed with no concern</small></td>
        <td><strong>{n.escalated}</strong><small>Sent to the assigned doctor</small></td>
        <td><strong>{n.carePlans}</strong><small>{n.appointments} appointments scheduled</small></td>
        <td><strong>{n.share === null ? '—' : `${n.share}%`}</strong><span className={`taal-bar status-${tone(n.status)}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={n.share ?? 0} aria-label={`Share of triage for ${n.name}`}><i style={{ width: `${n.share ?? 0}%` }} /></span></td>
        <td className="taal-reason"><p>{n.lastActive ? fmt(n.lastActive) : 'No activity yet'}</p><small>{n.actions14} actions in 14 days</small></td>
        <td><RowActions name={n.name} phone={n.phone} onOpen={() => setSelected(n.id)} /></td></tr>)}</tbody></table></div>
      {!r.filtered.length && <p className="care-empty">No nurses in this category.</p>}
      <footer className="taal-surface-foot">Active = an action in the last 3 days · Quiet = 4–7 days · Inactive = more than 7 days · Staff activity only, no patient details</footer></div>
    <Dialog open={!!nurse} onOpenChange={open => { if (!open) setSelected(''); }}><DialogContent className="taal-detail-dialog">{nurse && <StaffDetails name={nurse.name} title={nurse.title} status={nurse.status} phone={nurse.phone} joined={nurse.created_at} entries={data.audit.filter(e => e.staff_id === nurse.id)} metrics={[
      { icon: ClipboardList, label: 'Check-ins triaged', value: nurse.triaged, hint: nurse.share === null ? 'No triage yet' : `${nurse.share}% of all triage` },
      { icon: Check, label: 'Marked safe', value: nurse.safe, hint: 'Closed with no concern' },
      { icon: Stethoscope, label: 'Escalated', value: nurse.escalated, hint: 'Sent to the assigned doctor' },
      { icon: FileText, label: 'Care Plans created', value: nurse.carePlans, hint: `${nurse.appointments} appointments scheduled` }]} />}</DialogContent></Dialog>
  </>;
}

function StaffDetails({ name, title, status, phone, joined, entries, metrics }: { name: string; title: string; status: string; phone: string; joined: string; entries: Entry[]; metrics: { icon: typeof Home; label: string; value: ReactNode; hint: string }[] }) {
  return <>
    <div className="taal-detail-head"><span className="patient-initial">{initial(name)}</span><div><DialogTitle>{name}</DialogTitle><DialogDescription>{title} · Joined {fmtDay(joined)}</DialogDescription></div><span className={`taal-status status-${tone(status)}`}>{status}</span></div>
    <div className="taal-detail-metrics">{metrics.map(m => <div key={m.label}><span><m.icon size={14} />{m.label}</span><strong>{m.value}</strong><small>{m.hint}</small></div>)}</div>
    <section className="taal-detail-calendar"><header><h3>Recent activity</h3><small>{entries.length} recorded action{entries.length === 1 ? '' : 's'}</small></header><ActivityList entries={entries.slice(0, 8)} empty="No activity recorded yet." /></section>
    <footer className="taal-detail-footer"><div><small>Contact</small><p>{phone || 'No phone number added'}</p></div>{phone && <div className="taal-row-actions"><Button asChild variant="outline" size="sm"><a href={`tel:${tel(phone)}`}><Phone />Call {name}</a></Button></div>}</footer>
  </>;
}

function StaffDirectory({ data }: { data: Data }) {
  const [search, setSearch] = useState(''), [adding, setAdding] = useState(false), [notice, setNotice] = useState(''), [tab, setTab] = useState('all');
  const match = (s: { name: string; title: string }) => `${s.name} ${s.title}`.toLowerCase().includes(search.toLowerCase());
  const group = (label: string, rows: (Doctor | Nurse)[], note: (s: Doctor | Nurse) => string) => <section className="admin-staff-group">{tab === 'all' && <h2>{label} <span>{rows.length}</span></h2>}
    <div className="profile-list">{rows.filter(match).map(s => <div className="profile-item" key={s.id}><span className="patient-initial">{initial(s.name)}</span><div className="flex-1"><h3>{s.name}</h3><p>{s.title}{s.phone ? ` · ${s.phone}` : ''}</p></div><div className="profile-schedule"><span>{s.active ? 'Active' : 'Inactive'} · Joined {fmtDay(s.created_at)}</span><p>{note(s)}</p></div></div>)}
      {!rows.filter(match).length && <p className="care-empty">{rows.length ? 'No matching profiles.' : `No ${label.toLowerCase()} added yet.`}</p>}</div></section>;
  return <>
    <WorkspaceHeading title="Staff" description="Add doctors and nurses and see every existing profile. New profiles appear on the staff login straight away." />
    {notice && <HaloNotification message={notice} onClose={() => setNotice('')} />}
    <div className="ws-bar"><div className="ws-bar-cluster">
      <SearchToggle label="Search staff" placeholder="Search name or designation" value={search} onChange={setSearch}><GlassToggle label="Staff shown" value={tab} onChange={setTab} options={[{ key: 'all', label: 'All staff', count: data.doctors.length + data.nurses.length }, { key: 'doctors', label: 'Doctors', count: data.doctors.length }, { key: 'nurses', label: 'Nurses', count: data.nurses.length }]} /></SearchToggle>
      <Button className="ws-bar-action" onClick={() => setAdding(true)}><Plus />Add staff member</Button>
    </div></div>
    {tab !== 'nurses' && group('Doctors', data.doctors, s => 'assigned' in s ? `${s.assigned} assigned ${s.assigned === 1 ? 'baby' : 'babies'}` : '')}
    {tab !== 'doctors' && group('Nurses', data.nurses, s => 'triaged' in s ? `${s.triaged} check-ins triaged` : '')}
    <Dialog open={adding} onOpenChange={setAdding}><DialogContent className="admin-staff-dialog">{adding && <StaffForm onDone={(name, email) => { setAdding(false); setNotice(email ? `${name} was added and can sign in as ${email} with the demo password.` : `${name} was added, but the login could not be created. Please add them again.`); }} />}</DialogContent></Dialog>
  </>;
}

function StaffForm({ onDone }: { onDone: (name: string, email: string | null) => void }) {
  const create = useServerFn(createStaff); const qc = useQueryClient();
  const [role, setRole] = useState<'doctor' | 'nurse'>('doctor'), [name, setName] = useState(''), [title, setTitle] = useState(''), [phone, setPhone] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function submit() {
    if (name.trim().length < 2) { setError('Enter the full name'); return; } if (title.trim().length < 2) { setError('Enter the designation'); return; }
    setBusy(true); setError('');
    try { const r = await create({ data: { name, role, title, phone } }); await qc.invalidateQueries({ queryKey: ['admin-data'] }); await qc.invalidateQueries({ queryKey: ['staff-demo-directory'] }); onDone(r.name, r.email); }
    catch (e) { setError(errorText(e, 'The staff profile could not be created.')); setBusy(false); }
  }
  return <form className="admin-staff-form" onSubmit={e => { e.preventDefault(); void submit(); }}>
    <DialogTitle>Add staff member</DialogTitle><DialogDescription>Create a doctor or nurse profile. A login email is made from their first name and they can sign in right away with the demo password.</DialogDescription>
    <label className="care-field"><span>Role</span><select aria-label="Role" value={role} onChange={e => setRole(e.target.value === 'nurse' ? 'nurse' : 'doctor')}><option value="doctor">Doctor</option><option value="nurse">Nurse</option></select></label>
    <label className="care-field"><span>Full name</span><input aria-label="Full name" value={name} onChange={e => setName(e.target.value)} maxLength={100} placeholder={role === 'doctor' ? 'Dr. Neha Kapoor' : 'Anita George'} /></label>
    <label className="care-field"><span>Designation</span><input aria-label="Designation" value={title} onChange={e => setTitle(e.target.value)} maxLength={100} placeholder={role === 'doctor' ? 'Paediatrician' : 'Staff Nurse · NICU'} /></label>
    <label className="care-field"><span>Phone (optional)</span><input aria-label="Phone" type="tel" value={phone} onChange={e => setPhone(e.target.value)} maxLength={30} placeholder="+91 98765 43210" /></label>
    {error && <p role="alert" className="cp-error">{error}</p>}
    <div className="admin-staff-form-actions"><Button type="submit" disabled={busy}>{busy ? 'Adding…' : `Add ${role}`}</Button></div>
  </form>;
}

function AuditTable({ title, entries, search }: { title: string; entries: Entry[]; search: string }) {
  const [shown, setShown] = useState(15);
  useEffect(() => setShown(15), [search]);
  const rows = entries.filter(e => `${e.staff_name} ${e.action} ${e.detail}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="taal-surface admin-audit"><header className="taal-surface-head"><div><h2>{title}</h2><p>{search ? `${rows.length} of ${entries.length} recorded actions` : `${entries.length} recorded action${entries.length === 1 ? '' : 's'}`}</p></div></header>
    <div className="taal-table-wrap"><table className="taal-table"><thead><tr><th>When</th><th>Staff member</th><th>Role</th><th>Action</th><th>Details</th></tr></thead>
      <tbody>{rows.slice(0, shown).map(e => <tr key={e.id}><td><time dateTime={e.created_at}>{fmt(e.created_at)}</time></td><td><span className="taal-name">{e.staff_name}</span></td><td>{roleName(e.staff_role)}</td><td><span className="admin-action">{e.action}</span></td><td className="taal-reason"><p>{e.detail || '—'}</p></td></tr>)}</tbody></table></div>
    {!rows.length && <p className="care-empty">{entries.length ? 'No matching actions.' : 'No actions recorded yet.'}</p>}
    {rows.length > shown && <footer className="taal-surface-foot"><Button variant="outline" size="sm" onClick={() => setShown(n => n + 15)}>Show more</Button><span>Showing {shown} of {rows.length}</span></footer>}
  </section>;
}
function AuditLogs({ data }: { data: Data }) {
  const [tab, setTab] = useState('all'), [search, setSearch] = useState('');
  const doctors = data.audit.filter(e => e.staff_role === 'doctor'), nurses = data.audit.filter(e => e.staff_role === 'nurse');
  // Sign-in entries for doctors and nurses are in both lists, so "All events" keeps each entry once, newest first.
  const all = [...new Map([...data.audit, ...data.security].map(e => [e.id, e])).values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const logs: Record<string, { title: string; entries: Entry[] }> = { all: { title: 'All events', entries: all }, doctor: { title: 'Doctor audit log', entries: doctors }, nurse: { title: 'Nurse audit log', entries: nurses }, security: { title: 'Sign-in and access log', entries: data.security } };
  const log = logs[tab] ?? logs['all']!;
  return <>
    <WorkspaceHeading title="Audit Logs" description="Every action taken by doctors and nurses, plus every sign-in, refused request and paused sign-in. Baby and caregiver details are never recorded here." />
    <div className="ws-bar"><SearchToggle label="Search the audit log" placeholder="Search name or action" value={search} onChange={setSearch}><GlassToggle label="Audit log shown" value={tab} onChange={setTab} options={[{ key: 'all', label: 'All events', count: all.length }, { key: 'doctor', label: 'Doctor log', count: doctors.length }, { key: 'nurse', label: 'Nurse log', count: nurses.length }, { key: 'security', label: 'Sign-in & access', count: data.security.length }]} /></SearchToggle></div>
    <AuditTable key={tab} title={log.title} entries={log.entries} search={search} />
    <p className="admin-audit-note"><ShieldCheck aria-hidden="true" />Audit entries are written by the system when a staff member acts and cannot be edited.</p>
  </>;
}
