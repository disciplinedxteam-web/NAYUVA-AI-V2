import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { Activity, ArrowDownRight, ArrowUpRight, Baby, ChevronLeft, ChevronRight, Download, Eye, FileText, Loader2, ShieldCheck, Stethoscope, Timer, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GlassToggle } from '@/components/ui/glass-toggle';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { getOutcomeReports } from '@/lib/care.functions';
import { change, duration, type Count, type MonthlyReport } from '@/lib/report-domain';
import { errorText } from '@/lib/security';
import { WorkspaceHeading } from './workspace-heading';
import { HistoryButton, HistoryScreen } from './history-screen';
import { DocumentViewer } from './document-viewer';
import { buildPdf, saveBlob } from './lekha-document';

type Reports = Awaited<ReturnType<typeof getOutcomeReports>>;
type Info = Pick<Reports, 'generatedAt' | 'preparedBy' | 'facility'>;
const RED = 'var(--report-red)', AMBER = 'var(--report-amber)', GREEN = 'var(--report-green)', ROSE = 'var(--primary)', SOFT = 'var(--report-soft)';
const show = (v: number | null, unit = '') => v === null ? '—' : `${v}${unit}`;
const day = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fileName = (r: MonthlyReport) => `Nayuva-Outcome-Report-${r.key}.pdf`;
const status = (r: MonthlyReport) => r.inProgress ? 'Month to date' : 'Final';

/** The ten headline numbers, in the order the hospital asked for them; shared by the screen and the document. */
function keyNumbers(r: MonthlyReport) {
  return [
    { label: 'Newborns monitored', value: String(r.monitored), note: 'Babies under active care during the month' },
    { label: 'Expected check-ins', value: String(r.expected), note: 'Scheduled check-ins whose deadline has passed' },
    { label: 'Completed check-ins', value: String(r.completed), note: 'Submitted by the family for their scheduled time' },
    { label: 'Missed check-ins', value: String(r.missed), note: 'Not completed before the next one was due' },
    { label: 'Check-in completion rate', value: show(r.completionRate, '%'), note: 'Completed out of expected' },
    { label: 'Risk distribution', value: `${r.risk.red} · ${r.risk.yellow} · ${r.risk.green}`, note: 'Priority (red) · Review (yellow) · Routine (green)' },
    { label: 'Total escalations', value: String(r.escalations.total), note: 'Check-ins a nurse sent to the assigned doctor' },
    { label: 'Resolved escalations', value: String(r.escalations.resolved), note: 'Reviewed and documented by the doctor' },
    { label: 'Pending escalations', value: String(r.escalations.pending), note: 'Still waiting for the doctor' },
    { label: 'Tele-call follow-ups', value: String(r.followUpCalls), note: 'Documented follow-up calls by the care team' },
  ];
}

function Trend({ delta, unit, goodWhenUp = true }: { delta: number | null; unit: string; goodWhenUp?: boolean }) {
  if (delta === null) return <span className="report-trend is-flat">No earlier month</span>;
  if (delta === 0) return <span className="report-trend is-flat">Same as last month</span>;
  const up = delta > 0, good = up === goodWhenUp;
  return <span className={`report-trend ${good ? 'is-good' : 'is-bad'}`}>{up ? <ArrowUpRight aria-hidden="true" /> : <ArrowDownRight aria-hidden="true" />}{Math.abs(delta)}{unit} vs last month</span>;
}
function Panel({ title, hint, wide, children }: { title: string; hint: string; wide?: boolean; children: ReactNode }) {
  return <section className={`report-panel ${wide ? 'is-wide' : ''}`}><header><h2>{title}</h2><p>{hint}</p></header>{children}</section>;
}
const Nothing = ({ children }: { children: ReactNode }) => <p className="report-nothing">{children}</p>;

function HBars({ data, name, color = ROSE, empty }: { data: Count[]; name: string; color?: string; empty: string }) {
  if (!data.some(d => d.value)) return <Nothing>{empty}</Nothing>;
  const config = { value: { label: name, color } } satisfies ChartConfig;
  return <ChartContainer config={config} className="report-chart" style={{ height: Math.max(120, data.length * 42 + 20) }}>
    <BarChart data={data} layout="vertical" margin={{ left: 4, right: 28, top: 4, bottom: 4 }} accessibilityLayer>
      <XAxis type="number" hide allowDecimals={false} /><YAxis type="category" dataKey="label" width={150} tickLine={false} axisLine={false} />
      <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel={false} />} />
      <Bar isAnimationActive={false} dataKey="value" fill="var(--color-value)" radius={8} barSize={18} label={{ position: 'right', fontSize: 12, fontWeight: 700 }} />
    </BarChart>
  </ChartContainer>;
}
function Weekly({ r }: { r: MonthlyReport }) {
  if (!r.expected) return <Nothing>No scheduled check-in has reached its deadline in this month yet.</Nothing>;
  const config = { completed: { label: 'Completed', color: GREEN }, missed: { label: 'Missed', color: SOFT } } satisfies ChartConfig;
  return <ChartContainer config={config} className="report-chart" style={{ height: 250 }}>
    <BarChart data={r.weeks} margin={{ left: -18, right: 8, top: 8 }} accessibilityLayer>
      <CartesianGrid vertical={false} /><XAxis dataKey="label" tickLine={false} axisLine={false} tickFormatter={v => `Day ${v}`} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} />
      <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={v => `Days ${v}`} />} /><ChartLegend content={<ChartLegendContent />} />
      <Bar isAnimationActive={false} dataKey="completed" stackId="a" fill="var(--color-completed)" radius={[0, 0, 6, 6]} /><Bar isAnimationActive={false} dataKey="missed" stackId="a" fill="var(--color-missed)" radius={[6, 6, 0, 0]} />
    </BarChart>
  </ChartContainer>;
}
function Risk({ r }: { r: MonthlyReport }) {
  if (!r.risk.total) return <Nothing>No check-in was received in this month.</Nothing>;
  const data = [{ key: 'red', label: 'Priority', value: r.risk.red, fill: RED }, { key: 'yellow', label: 'Review', value: r.risk.yellow, fill: AMBER }, { key: 'green', label: 'Routine', value: r.risk.green, fill: GREEN }];
  const config = { value: { label: 'Check-ins' }, red: { label: 'Priority', color: RED }, yellow: { label: 'Review', color: AMBER }, green: { label: 'Routine', color: GREEN } } satisfies ChartConfig;
  return <div className="report-donut">
    <ChartContainer config={config} className="report-chart" style={{ height: 210 }}>
      <PieChart accessibilityLayer><ChartTooltip content={<ChartTooltipContent nameKey="key" hideLabel />} /><Pie isAnimationActive={false} data={data} dataKey="value" nameKey="key" innerRadius={58} outerRadius={90} paddingAngle={3} strokeWidth={0}>{data.map(d => <Cell key={d.key} fill={d.fill} />)}</Pie></PieChart>
    </ChartContainer>
    <ul>{data.map(d => <li key={d.key}><i style={{ background: d.fill }} /><span>{d.label}</span><strong>{d.value}</strong><small>{Math.round(d.value / r.risk.total * 100)}%</small></li>)}</ul>
  </div>;
}
/** Each step as a share of the first, so the drop from check-in to resolved escalation reads at a glance. */
function Funnel({ steps }: { steps: { label: string; value: number; tone: string }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return <ol className="report-funnel">{steps.map(s => <li key={s.label}><div><span>{s.label}</span><strong>{s.value}</strong></div><span className="report-funnel-track" role="meter" aria-label={s.label} aria-valuemin={0} aria-valuemax={top} aria-valuenow={s.value}><i style={{ width: `${Math.max(s.value ? 3 : 0, s.value / top * 100)}%`, background: s.tone }} /></span></li>)}</ol>;
}
const funnel = (r: MonthlyReport) => [{ label: 'Check-ins received', value: r.risk.total, tone: ROSE }, { label: 'Triaged by a nurse', value: r.triage.reviewed, tone: ROSE }, { label: 'Escalated to a doctor', value: r.escalations.total, tone: AMBER }, { label: 'Resolved by the doctor', value: r.escalations.resolved, tone: GREEN }];
const engagement = (r: MonthlyReport): Count[] => [{ label: 'On track (80%+)', value: r.engagement.active }, { label: 'Falling behind (50–79%)', value: r.engagement.overdue }, { label: 'Not responding (<50%)', value: r.engagement.unresponsive }];
const consultations = (r: MonthlyReport): Count[] => [{ label: 'In-person visits', value: r.visits.inPerson }, { label: 'Video consultations', value: r.visits.online }, { label: 'Follow-up calls', value: r.followUpCalls }];
const channels = (r: MonthlyReport): Count[] => [{ label: 'Voice on the website', value: r.channels.web }, { label: 'Phone call from Svara', value: r.channels.phone }];

/** A4 pages of the formal report; the same pages are shown on screen and rendered into the PDF. */
function Sheets({ r, info, only }: { r: MonthlyReport; info: Info; only?: number }) {
  const head = <header className="lekha-a4-head"><div><img src="/favicon.png" alt="" onError={e => { e.currentTarget.style.display = 'none'; }} /><strong>Nayuva</strong><small>Newborn continuity of care</small></div><div><span>Monthly outcome report</span><small>{r.label} · {status(r)}</small></div></header>;
  const foot = (n: number) => <footer className="lekha-a4-foot">{n === 2 ? <div className="lekha-a4-sign signed"><ShieldCheck size={16} /><span>Prepared by {info.preparedBy}</span></div> : <span />}<small>Clinic-wide counts only · No baby or caregiver is identified · Page {n} of 2</small></footer>;
  const bars = (title: string, rows: Count[], empty: string) => { const top = Math.max(1, ...rows.map(x => x.value)); return <section className="report-doc-block"><h3>{title}</h3>{rows.some(x => x.value) ? rows.map(x => <div className="report-doc-bar" key={x.label}><span>{x.label}</span><i><b style={{ width: `${x.value / top * 100}%` }} /></i><strong>{x.value}</strong></div>) : <p>{empty}</p>}</section>; };
  return <>
    {only !== 1 && <article className="lekha-a4 report-doc" aria-label="Monthly outcome report page 1 of 2">{head}
      <dl className="lekha-a4-meta">{[['Hospital', info.facility], ['Period', r.label], ['Status', status(r)], ['Prepared by', info.preparedBy], ['Generated', day(info.generatedAt)], ['New Care Plans', String(r.enrolled)]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <section className="lekha-a4-body">
        <table className="report-doc-table"><thead><tr><th>Outcome</th><th>Result</th><th>What it counts</th></tr></thead><tbody>{keyNumbers(r).map(k => <tr key={k.label}><th scope="row">{k.label}</th><td>{k.value}</td><td>{k.note}</td></tr>)}</tbody></table>
        <div className="lekha-a4-summary"><h3>Summary</h3><p>{r.expected ? `${r.completed} of ${r.expected} scheduled check-ins were completed (${show(r.completionRate, '%')}) across ${r.monitored} newborns.` : `${r.monitored} newborns were under care; no scheduled check-in reached its deadline.`} {r.escalations.total ? `Nurses escalated ${r.escalations.total} check-in${r.escalations.total === 1 ? '' : 's'} to doctors, of which ${r.escalations.resolved} ${r.escalations.resolved === 1 ? 'is' : 'are'} resolved and ${r.escalations.pending} still waiting.` : 'No check-in was escalated to a doctor.'} Median time from a check-in arriving to a nurse’s decision: {duration(r.triage.medianMinutes)}.</p></div>
      </section>{foot(1)}
    </article>}
    {only !== 0 && <article className="lekha-a4 report-doc" aria-label="Monthly outcome report page 2 of 2">{head}
      <section className="lekha-a4-body report-doc-grid">
        {bars('Check-ins by week (completed)', r.weeks.map(w => ({ label: `Days ${w.label} · ${w.missed} missed`, value: w.completed })), 'No check-in reached its deadline.')}
        {bars('Risk distribution', [{ label: 'Priority (red)', value: r.risk.red }, { label: 'Review (yellow)', value: r.risk.yellow }, { label: 'Routine (green)', value: r.risk.green }], 'No check-in received.')}
        {bars('From check-in to resolution', funnel(r).map(s => ({ label: s.label, value: s.value })), 'No check-in received.')}
        {bars('Family follow-up activity', engagement(r), 'No family had a check-in due.')}
        {bars('Most reported concerns', r.concerns, 'No concern was recorded.')}
        {bars('Consultations and follow-up', consultations(r), 'No consultation or follow-up call recorded.')}
        {bars('Caregiver languages', r.languages, 'No language recorded.')}
        {bars('Newborn conditions in care', r.conditions, 'No condition recorded.')}
      </section>{foot(2)}
    </article>}
  </>;
}
const A4_W = 794, A4_H = 1123;
function ReportDocument({ r, info }: { r: MonthlyReport; info: Info }) {
  const stage = useRef<HTMLDivElement>(null), pdfRoot = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(0.8), [zoom, setZoom] = useState(0), [page, setPage] = useState(0), [saving, setSaving] = useState(false), [err, setErr] = useState('');
  useLayoutEffect(() => { const el = stage.current; if (!el) return; const measure = () => setFit(Math.max(0.35, Math.min(1, (el.clientWidth - 48) / A4_W))); measure(); const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect(); }, []);
  const scale = Math.max(0.35, Math.min(2, fit + zoom * 0.25));
  const frames = () => Array.from(stage.current?.querySelectorAll<HTMLElement>('.lekha-doc-frame') ?? []);
  const goTo = (i: number) => { const s = frames()[i]; if (s && stage.current) stage.current.scrollTo({ top: s.offsetTop - 16, behavior: 'smooth' }); setPage(i); };
  const onScroll = () => { const el = stage.current; if (!el) return; const mid = el.scrollTop + el.clientHeight / 3; let cur = 0; frames().forEach((s, i) => { if (s.offsetTop <= mid) cur = i; }); setPage(cur); };
  async function download() { setSaving(true); setErr(''); try { saveBlob(await buildPdf(pdfRoot.current), fileName(r)); } catch (e) { setErr(errorText(e, 'The PDF could not be created.')); } finally { setSaving(false); } }
  return <div className="lekha-doc-viewer">
    <div className="doc-toolbar" role="toolbar" aria-label="Document controls">
      <div className="doc-tool-group"><Button variant="ghost" size="icon" aria-label="Previous page" disabled={page === 0} onClick={() => goTo(page - 1)}><ChevronLeft /></Button><span className="doc-tool-label">Page <b>{page + 1}</b> of 2</span><Button variant="ghost" size="icon" aria-label="Next page" disabled={page >= 1} onClick={() => goTo(page + 1)}><ChevronRight /></Button></div>
      <div className="doc-tool-group"><Button variant="ghost" size="icon" aria-label="Zoom out" disabled={scale <= 0.36} onClick={() => setZoom(z => z - 1)}><ZoomOut /></Button><span className="doc-tool-label">{Math.round(scale * 100)}%</span><Button variant="ghost" size="icon" aria-label="Zoom in" disabled={scale >= 1.99} onClick={() => setZoom(z => z + 1)}><ZoomIn /></Button></div>
      <div className="doc-tool-group is-actions"><Button variant="ghost" size="icon" aria-label="Download PDF" title="Download PDF" disabled={saving} onClick={() => void download()}>{saving ? <Loader2 className="animate-spin" /> : <Download />}</Button></div>
    </div>
    {err && <p role="alert" className="doc-tool-error">{err}</p>}
    <div ref={stage} className="lekha-doc-stage report-doc-stage" onScroll={onScroll}>
      {[0, 1].map(i => <div key={i} className="lekha-doc-frame" style={{ width: A4_W * scale, height: A4_H * scale }}><div style={{ width: A4_W, height: A4_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}><Sheets r={r} info={info} only={i} /></div></div>)}
    </div>
    <PdfRoot r={r} info={info} rootRef={pdfRoot} />
  </div>;
}
const PdfRoot = ({ r, info, rootRef }: { r: MonthlyReport; info: Info; rootRef: RefObject<HTMLDivElement | null> }) => <div ref={rootRef} className="lekha-pdf-root" aria-hidden="true"><Sheets r={r} info={info} /></div>;

/** View and download icons for one month's report, matching the document icons used on care records. */
function ReportActions({ r, info, onView }: { r: MonthlyReport; info: Info; onView: () => void }) {
  const root = useRef<HTMLDivElement>(null); const [saving, setSaving] = useState(false), [err, setErr] = useState('');
  async function download() { setSaving(true); setErr(''); try { saveBlob(await buildPdf(root.current), fileName(r)); } catch (e) { setErr(errorText(e, 'The PDF could not be created.')); } finally { setSaving(false); } }
  return <div className="doc-icons report-actions">
    <Button type="button" variant="ghost" size="icon" aria-label={`View ${r.label} report`} title="View report" onClick={onView}><Eye /></Button>
    <Button type="button" variant="ghost" size="icon" aria-label={`Download ${r.label} report`} title="Download PDF" disabled={saving} onClick={() => void download()}>{saving ? <Loader2 className="animate-spin" /> : <Download />}</Button>
    {err && <p className="doc-msg" role="alert">{err}</p>}
    <PdfRoot r={r} info={info} rootRef={root} />
  </div>;
}

const TABS = [{ key: 'overview', label: 'Overview' }, { key: 'checkins', label: 'Check-ins' }, { key: 'escalations', label: 'Escalations' }, { key: 'families', label: 'Families' }];
export function ReportsWorkspace() {
  const get = useServerFn(getOutcomeReports), q = useQuery({ queryKey: ['outcome-reports'], queryFn: get, staleTime: 60000 });
  const [tab, setTab] = useState('overview'), [month, setMonth] = useState(''), [viewing, setViewing] = useState(''), [history, setHistory] = useState(false);
  const months = q.data?.months ?? [], index = Math.max(0, months.findIndex(m => m.key === month)), r = months[index], prev = months[index + 1], doc = months.find(m => m.key === viewing);
  return <>
    <WorkspaceHeading title="Reports" description="Monthly outcomes across every newborn in care, ready to view and download." />
    {q.isError ? <div className="care-empty" role="alert"><p>{errorText(q.error, 'The report could not be prepared.')}</p><Button variant="outline" onClick={() => void q.refetch()}>Try again</Button></div>
      : !q.data || !r ? <div className="care-empty"><p>Preparing this month’s report…</p></div> : <>
      <div className="ws-bar"><div className="ws-bar-cluster">
        <GlassToggle label="Report view" options={TABS} value={tab} onChange={setTab} />
        <Button className="ws-bar-action" onClick={() => setViewing(r.key)}><FileText />View report</Button>
        <HistoryButton label="Past reports" onClick={() => setHistory(true)} />
      </div></div>
      <div className="report-period"><div><h2>{r.label}</h2><span className={`report-status ${r.inProgress ? 'is-live' : ''}`}>{status(r)}</span></div><p>Generated {day(q.data.generatedAt)} · {q.data.facility}</p></div>
      <div className="report-kpis">
        <article><span><Baby aria-hidden="true" />Newborns monitored</span><strong>{r.monitored}</strong><small>{r.enrolled} new Care Plan{r.enrolled === 1 ? '' : 's'} this month</small><Trend delta={change(r.monitored, prev?.monitored)} unit="" /></article>
        <article><span><Activity aria-hidden="true" />Check-in completion</span><strong>{show(r.completionRate, '%')}</strong><small>{r.completed} of {r.expected} completed · {r.missed} missed</small><Trend delta={change(r.completionRate, prev?.completionRate)} unit=" pts" /></article>
        <article><span><Stethoscope aria-hidden="true" />Escalations resolved</span><strong>{show(r.escalations.resolutionRate, '%')}</strong><small>{r.escalations.resolved} of {r.escalations.total} resolved · {r.escalations.pending} pending</small><Trend delta={change(r.escalations.resolutionRate, prev?.escalations.resolutionRate)} unit=" pts" /></article>
        <article><span><Timer aria-hidden="true" />Median triage time</span><strong>{duration(r.triage.medianMinutes)}</strong><small>{r.triage.reviewed} triaged · {r.triage.waiting} waiting for a nurse</small><Trend delta={change(r.triage.medianMinutes, prev?.triage.medianMinutes)} unit=" min" goodWhenUp={false} /></article>
      </div>
      <div className="report-grid">
        {tab === 'overview' && <>
          <Panel wide title="Key numbers" hint="The monthly outcome figures for the whole hospital."><dl className="report-numbers">{keyNumbers(r).map(k => <div key={k.label}><dt>{k.label}</dt><dd>{k.value}</dd><small>{k.note}</small></div>)}</dl></Panel>
          <Panel title="Check-ins by week" hint="Completed and missed scheduled check-ins."><Weekly r={r} /></Panel>
          <Panel title="Risk distribution" hint="How Svara check-ins were categorised."><Risk r={r} /></Panel>
        </>}
        {tab === 'checkins' && <>
          <Panel wide title="Check-ins by week" hint={`${r.completed} completed and ${r.missed} missed out of ${r.expected} expected.`}><Weekly r={r} /></Panel>
          <Panel title="Family follow-up activity" hint="Families grouped by how many scheduled check-ins they completed. This is activity, not clinical risk."><HBars data={engagement(r)} name="Families" empty="No family had a check-in due in this month." /></Panel>
          <Panel title="How families checked in" hint="Completed Svara check-ins by channel."><HBars data={channels(r)} name="Check-ins" color={GREEN} empty="No check-in was completed in this month." /></Panel>
        </>}
        {tab === 'escalations' && <>
          <Panel title="From check-in to resolution" hint="Every check-in reaches a nurse first; only escalated ones go to a doctor."><Funnel steps={funnel(r)} /></Panel>
          <Panel title="Risk distribution" hint="Priority (red), Review (yellow) and Routine (green) check-ins."><Risk r={r} /></Panel>
          <Panel wide title="Most reported concerns" hint="Topics flagged as a concern in check-ins this month."><HBars data={r.concerns} name="Check-ins" color={AMBER} empty="No concern was recorded in this month." /></Panel>
        </>}
        {tab === 'families' && <>
          <Panel title="Caregiver languages" hint="The language each family chose for their care."><HBars data={r.languages} name="Families" empty="No language is recorded yet." /></Panel>
          <Panel title="Newborn conditions in care" hint="Conditions recorded in Care Plans."><HBars data={r.conditions} name="Babies" color={AMBER} empty="No condition is recorded in the Care Plans." /></Panel>
          <Panel wide title="Consultations and follow-up" hint="Completed visits and documented follow-up calls."><HBars data={consultations(r)} name="Completed" color={GREEN} empty="No consultation or follow-up call was recorded in this month." /></Panel>
        </>}
      </div>
      <p className="admin-audit-note"><ShieldCheck aria-hidden="true" />Reports show clinic-wide counts only. No baby or caregiver is named in a report or its PDF.</p>
      {history && <HistoryScreen title="Past reports" description="One outcome report for every month since the first Care Plan." onClose={() => setHistory(false)}>
        <ul className="report-history">{months.map(m => <li key={m.key}>
          <div className="report-history-head"><div><h3>{m.label}</h3><span className={`report-status ${m.inProgress ? 'is-live' : ''}`}>{status(m)}</span></div><ReportActions r={m} info={q.data} onView={() => setViewing(m.key)} /></div>
          <dl><div><dt>Newborns</dt><dd>{m.monitored}</dd></div><div><dt>Completion</dt><dd>{show(m.completionRate, '%')}</dd></div><div><dt>Escalations</dt><dd>{m.escalations.total}</dd></div><div><dt>Pending</dt><dd>{m.escalations.pending}</dd></div></dl>
          <Button variant="outline" size="sm" onClick={() => { setMonth(m.key); setHistory(false); }}>Open charts<ChevronRight /></Button>
        </li>)}</ul>
      </HistoryScreen>}
      {doc && <DocumentViewer title={`${doc.label} outcome report`} onClose={() => setViewing('')}><ReportDocument r={doc} info={q.data} /></DocumentViewer>}
    </>}
  </>;
}
