import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { Activity, ArrowDownRight, ArrowUpRight, Baby, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Download, Eye, FileText, Loader2, PhoneCall, ShieldCheck, Stethoscope, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart';
import { getOutcomeReports } from '@/lib/care.functions';
import { change, duration, type Count, type MonthlyReport } from '@/lib/report-domain';
import { reportSpeech } from '@/lib/read-aloud';
import { errorText } from '@/lib/security';
import { WorkspaceHeading } from './workspace-heading';
import { HistoryButton, HistoryScreen } from './history-screen';
import { DocumentViewer } from './document-viewer';
import { ReadAloudButton } from './read-aloud';
import { buildPdf, saveBlob } from './lekha-document';

type Reports = Awaited<ReturnType<typeof getOutcomeReports>>;
type Info = Pick<Reports, 'generatedAt' | 'preparedBy' | 'facility'>;
const RED = 'var(--report-red)', AMBER = 'var(--report-amber)', GREEN = 'var(--report-green)', ROSE = 'var(--primary)', SOFT = 'var(--report-soft)';
// The PDF is drawn from a picture of the page, where theme colours inside drawings are lost, so its charts use fixed inks.
const INK = { rose: '#9b4d68', soft: '#f1d3dc', red: '#d5524a', amber: '#e2a23a', green: '#3d9b7c', track: '#f5ecef' };
const show = (v: number | null, unit = '') => v === null ? '—' : `${v}${unit}`;
const day = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fileName = (r: MonthlyReport) => `Nayuva-Outcome-Report-${r.key}.pdf`;
const status = (r: MonthlyReport) => r.inProgress ? 'Month to date' : 'Final';

/** The ten headline numbers the hospital asked for, kept together in the document. */
function keyNumbers(r: MonthlyReport) {
  return [
    { label: 'Newborns monitored', value: String(r.monitored) }, { label: 'Expected check-ins', value: String(r.expected) },
    { label: 'Completed check-ins', value: String(r.completed) }, { label: 'Missed check-ins', value: String(r.missed) },
    { label: 'Completion rate', value: show(r.completionRate, '%') }, { label: 'Risk: red · yellow · green', value: `${r.risk.red} · ${r.risk.yellow} · ${r.risk.green}` },
    { label: 'Total escalations', value: String(r.escalations.total) }, { label: 'Resolved escalations', value: String(r.escalations.resolved) },
    { label: 'Pending escalations', value: String(r.escalations.pending) }, { label: 'Tele-call follow-ups', value: String(r.followUpCalls) },
  ];
}
const riskParts = (r: MonthlyReport, c: { red: string; amber: string; green: string }) => [{ label: 'Priority', value: r.risk.red, color: c.red }, { label: 'Review', value: r.risk.yellow, color: c.amber }, { label: 'Routine', value: r.risk.green, color: c.green }];
const funnel = (r: MonthlyReport, c: { rose: string; amber: string; green: string }) => [{ label: 'Check-ins received', value: r.risk.total, tone: c.rose }, { label: 'Triaged by a nurse', value: r.triage.reviewed, tone: c.rose }, { label: 'Escalated to a doctor', value: r.escalations.total, tone: c.amber }, { label: 'Resolved by the doctor', value: r.escalations.resolved, tone: c.green }];
const engagement = (r: MonthlyReport): Count[] => [{ label: 'On track (80%+)', value: r.engagement.active }, { label: 'Falling behind (50–79%)', value: r.engagement.overdue }, { label: 'Not responding (<50%)', value: r.engagement.unresponsive }];
const consultations = (r: MonthlyReport): Count[] => [{ label: 'In-person visits', value: r.visits.inPerson }, { label: 'Video consultations', value: r.visits.online }, { label: 'Follow-up calls', value: r.followUpCalls }];

function Trend({ delta, unit, goodWhenUp = true }: { delta: number | null; unit: string; goodWhenUp?: boolean }) {
  if (delta === null) return <span className="report-trend is-flat">No earlier month</span>;
  if (delta === 0) return <span className="report-trend is-flat">Same as last month</span>;
  const up = delta > 0, good = up === goodWhenUp;
  return <span className={`report-trend ${good ? 'is-good' : 'is-bad'}`}>{up ? <ArrowUpRight aria-hidden="true" /> : <ArrowDownRight aria-hidden="true" />}{Math.abs(delta)}{unit} vs last month</span>;
}
function Panel({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return <section className="report-panel"><header><h2>{title}</h2><p>{hint}</p></header>{children}</section>;
}
const Nothing = ({ children }: { children: ReactNode }) => <p className="report-nothing">{children}</p>;

/** A ring split into coloured shares with one figure in the middle; used on screen and in the document. */
function Ring({ parts, value, caption, size = 150 }: { parts: { label: string; value: number; color: string }[]; value: string; caption: string; size?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0), R = 44, C = 2 * Math.PI * R; let used = 0;
  return <div className="report-ring" style={{ width: size, height: size }}>
    <svg viewBox="0 0 110 110" width={size} height={size} aria-hidden="true"><circle cx="55" cy="55" r={R} fill="none" stroke={INK.track} strokeWidth="13" />
      {total > 0 && parts.map(p => { const len = p.value / total * C, at = used; used += len; return p.value ? <circle key={p.label} cx="55" cy="55" r={R} fill="none" stroke={p.color} strokeWidth="13" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-at} transform="rotate(-90 55 55)" /> : null; })}
    </svg>
    <div><strong>{value}</strong><small>{caption}</small></div>
  </div>;
}
function RingBlock({ parts, value, caption, size }: { parts: { label: string; value: number; color: string }[]; value: string; caption: string; size?: number }) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  return <div className="report-donut"><Ring parts={parts} value={value} caption={caption} {...(size ? { size } : {})} />
    <ul>{parts.map(p => <li key={p.label}><i style={{ background: p.color }} /><span>{p.label}</span><strong>{p.value}</strong><small>{total ? Math.round(p.value / total * 100) : 0}%</small></li>)}</ul>
  </div>;
}
function Weekly({ r }: { r: MonthlyReport }) {
  if (!r.expected) return <Nothing>No scheduled check-in has reached its deadline in this month yet.</Nothing>;
  const config = { completed: { label: 'Completed', color: GREEN }, missed: { label: 'Missed', color: SOFT } } satisfies ChartConfig;
  return <ChartContainer config={config} className="report-chart" style={{ height: 230 }}>
    <BarChart data={r.weeks} margin={{ left: -18, right: 8, top: 8 }} accessibilityLayer>
      <CartesianGrid vertical={false} /><XAxis dataKey="label" tickLine={false} axisLine={false} tickFormatter={v => `Day ${v}`} /><YAxis allowDecimals={false} tickLine={false} axisLine={false} />
      <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={v => `Days ${v}`} />} /><ChartLegend content={<ChartLegendContent />} />
      <Bar isAnimationActive={false} dataKey="completed" stackId="a" fill="var(--color-completed)" radius={[0, 0, 6, 6]} /><Bar isAnimationActive={false} dataKey="missed" stackId="a" fill="var(--color-missed)" radius={[6, 6, 0, 0]} />
    </BarChart>
  </ChartContainer>;
}
/** Each step as a share of the first, so the drop from check-in to resolved escalation reads at a glance. */
function Funnel({ steps }: { steps: { label: string; value: number; tone: string }[] }) {
  const top = Math.max(1, steps[0]?.value ?? 1);
  return <ol className="report-funnel">{steps.map(s => <li key={s.label}><div><span>{s.label}</span><strong>{s.value}</strong></div><span className="report-funnel-track" role="meter" aria-label={s.label} aria-valuemin={0} aria-valuemax={top} aria-valuenow={s.value}><i style={{ width: `${Math.max(s.value ? 3 : 0, s.value / top * 100)}%`, background: s.tone }} /></span></li>)}</ol>;
}
function Rows({ rows, color, empty }: { rows: Count[]; color: string; empty: string }) {
  const top = Math.max(1, ...rows.map(x => x.value));
  return rows.some(x => x.value) ? <div className="report-rows">{rows.map(x => <div className="report-doc-bar" key={x.label}><span>{x.label}</span><i><b style={{ width: `${x.value / top * 100}%`, background: color }} /></i><strong>{x.value}</strong></div>)}</div> : <Nothing>{empty}</Nothing>;
}

/** A4 pages of the formal report; the same pages are shown on screen and rendered into the PDF. */
function Sheets({ r, info, only }: { r: MonthlyReport; info: Info; only?: number }) {
  const head = <header className="lekha-a4-head"><div><img src="/favicon.png" alt="" onError={e => { e.currentTarget.style.display = 'none'; }} /><strong>Nayuva</strong><small>Newborn continuity of care</small></div><div><span>Monthly outcome report</span><small>{r.label} · {status(r)}</small></div></header>;
  const foot = (n: number) => <footer className="lekha-a4-foot">{n === 2 ? <div className="lekha-a4-sign signed"><ShieldCheck size={16} /><span>Prepared by {info.preparedBy}</span></div> : <span />}<small>Clinic-wide counts only · No baby or caregiver is identified · Page {n} of 2</small></footer>;
  const block = (title: string, body: ReactNode) => <section className="report-doc-block"><h3>{title}</h3>{body}</section>;
  const bars = (title: string, rows: Count[], color: string, empty: string) => block(title, <Rows rows={rows} color={color} empty={empty} />);
  const top = Math.max(1, ...r.weeks.map(w => w.completed + w.missed)), steps = funnel(r, INK), widest = Math.max(1, steps[0]?.value ?? 1);
  return <>
    {only !== 1 && <article className="lekha-a4 report-doc" aria-label="Monthly outcome report page 1 of 2">{head}
      <dl className="lekha-a4-meta">{[['Hospital', info.facility], ['Period', r.label], ['Status', status(r)], ['Prepared by', info.preparedBy], ['Generated', day(info.generatedAt)], ['New Care Plans', String(r.enrolled)]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <section className="lekha-a4-body">
        <div className="report-doc-tiles">
          <div style={{ borderColor: INK.rose }}><strong>{r.monitored}</strong><span>Newborns monitored</span></div>
          <div style={{ borderColor: INK.green }}><strong>{show(r.completionRate, '%')}</strong><span>Check-ins completed</span></div>
          <div style={{ borderColor: INK.amber }}><strong>{r.escalations.total}</strong><span>Escalations to doctors</span></div>
          <div style={{ borderColor: INK.red }}><strong>{r.escalations.pending}</strong><span>Escalations pending</span></div>
        </div>
        <div className="report-doc-pair">
          {block('Check-in completion', <RingBlock size={128} value={show(r.completionRate, '%')} caption={`of ${r.expected} expected`} parts={[{ label: 'Completed', value: r.completed, color: INK.green }, { label: 'Missed', value: r.missed, color: INK.soft }]} />)}
          {block('Risk distribution', <RingBlock size={128} value={String(r.risk.total)} caption="check-ins" parts={riskParts(r, INK)} />)}
        </div>
        {block('Check-ins by week', r.expected ? <><div className="report-cols">{r.weeks.map(w => <div key={w.label}><strong>{w.completed + w.missed}</strong><div><span style={{ height: `${(w.completed + w.missed) / top * 100}%` }}><i style={{ flex: w.missed, background: INK.soft }} /><b style={{ flex: w.completed, background: INK.green }} /></span></div><small>Days {w.label}</small></div>)}</div><p className="report-doc-key"><i style={{ background: INK.green }} />Completed<i style={{ background: INK.soft }} />Missed</p></> : <p>No check-in reached its deadline.</p>)}
        <div className="lekha-a4-summary"><h3>Summary</h3><p>{r.expected ? `${r.completed} of ${r.expected} scheduled check-ins were completed (${show(r.completionRate, '%')}) across ${r.monitored} newborns.` : `${r.monitored} newborns were under care; no scheduled check-in reached its deadline.`} {r.escalations.total ? `Nurses escalated ${r.escalations.total} check-in${r.escalations.total === 1 ? '' : 's'} to doctors, of which ${r.escalations.resolved} ${r.escalations.resolved === 1 ? 'is' : 'are'} resolved and ${r.escalations.pending} still waiting.` : 'No check-in was escalated to a doctor.'} Median time from a check-in arriving to a nurse’s decision: {duration(r.triage.medianMinutes)}.</p></div>
      </section>{foot(1)}
    </article>}
    {only !== 0 && <article className="lekha-a4 report-doc" aria-label="Monthly outcome report page 2 of 2">{head}
      <section className="lekha-a4-body">
        <div className="report-doc-pair">
          {block('From check-in to resolution', r.risk.total ? <div className="report-doc-funnel">{steps.map(s => <div key={s.label}><i style={{ width: `${Math.max(16, s.value / widest * 100)}%`, background: s.tone }}>{s.value}</i><span>{s.label}</span></div>)}</div> : <p>No check-in received.</p>)}
          {bars('Most reported concerns', r.concerns, INK.amber, 'No concern was recorded.')}
        </div>
        <div className="report-doc-pair">
          {bars('Family follow-up activity', engagement(r), INK.rose, 'No family had a check-in due.')}
          {bars('Consultations and follow-up', consultations(r), INK.green, 'No consultation or follow-up call recorded.')}
        </div>
        <div className="report-doc-pair">
          {bars('Caregiver languages', r.languages, INK.rose, 'No language recorded.')}
          {bars('Newborn conditions in care', r.conditions, INK.amber, 'No condition recorded.')}
        </div>
        {block('All figures', <dl className="report-doc-figures">{keyNumbers(r).map(k => <div key={k.label}><dd>{k.value}</dd><dt>{k.label}</dt></div>)}</dl>)}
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
      <div className="doc-tool-group is-actions"><ReadAloudButton parts={() => reportSpeech(r, info.facility)} onError={setErr} /><Button variant="ghost" size="icon" aria-label="Download PDF" title="Download PDF" disabled={saving} onClick={() => void download()}>{saving ? <Loader2 className="animate-spin" /> : <Download />}</Button></div>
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

/** One screen: pick a month, read four numbers and four charts, and generate that month's report. */
export function ReportsWorkspace() {
  const get = useServerFn(getOutcomeReports), q = useQuery({ queryKey: ['outcome-reports'], queryFn: get, staleTime: 60000 });
  const [month, setMonth] = useState(''), [viewing, setViewing] = useState(''), [history, setHistory] = useState(false), [making, setMaking] = useState(false);
  const months = q.data?.months ?? [], index = Math.max(0, months.findIndex(m => m.key === month)), r = months[index], prev = months[index + 1], doc = months.find(m => m.key === viewing);
  // Generating reads the live records again, so the document always holds the latest counts for the chosen month.
  async function generate(key: string) { setMaking(true); try { const res = await q.refetch(); if (!res.isError) setViewing(key); } finally { setMaking(false); } }
  return <>
    <WorkspaceHeading title="Reports" description="Pick a month to see how check-ins and escalations went across the hospital." />
    {q.isError ? <div className="care-empty" role="alert"><p>{errorText(q.error, 'The report could not be prepared.')}</p><Button variant="outline" onClick={() => void q.refetch()}>Try again</Button></div>
      : !q.data || !r ? <div className="care-empty"><p>Preparing this month’s report…</p></div> : <>
      <div className="ws-bar"><div className="ws-bar-cluster">
        <DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="pill-trigger report-month" aria-label="Choose month"><span className="pill-glider"><CalendarDays /></span><span className="pill-label">{r.label}</span><ChevronDown size={14} /></button></DropdownMenuTrigger>
          <DropdownMenuContent align="start" sideOffset={8} className="nv-select-menu pill-menu">{months.map(m => <DropdownMenuItem key={m.key} onSelect={() => setMonth(m.key)}>{m.key === r.key && <Check />}{m.label}<small className="report-month-status">{status(m)}</small></DropdownMenuItem>)}</DropdownMenuContent>
        </DropdownMenu>
        <Button className="ws-bar-action" disabled={making} onClick={() => void generate(r.key)}>{making ? <Loader2 className="animate-spin" /> : <FileText />}{making ? 'Preparing report…' : 'Generate report'}</Button>
        <HistoryButton label="Past reports" onClick={() => setHistory(true)} />
      </div></div>
      <p className="report-updated"><span className={`report-status ${r.inProgress ? 'is-live' : ''}`}>{status(r)}</span>Updated {day(q.data.generatedAt)} · {q.data.facility}</p>
      <div className="report-kpis">
        <article><span><Baby aria-hidden="true" />Newborns monitored</span><strong>{r.monitored}</strong><small>{r.enrolled} new Care Plan{r.enrolled === 1 ? '' : 's'} this month</small><Trend delta={change(r.monitored, prev?.monitored)} unit="" /></article>
        <article><span><Activity aria-hidden="true" />Check-ins completed</span><strong>{show(r.completionRate, '%')}</strong><small>{r.completed} of {r.expected} expected · {r.missed} missed</small><Trend delta={change(r.completionRate, prev?.completionRate)} unit=" pts" /></article>
        <article><span><Stethoscope aria-hidden="true" />Escalations</span><strong>{r.escalations.total}</strong><small>{r.escalations.resolved} resolved · {r.escalations.pending} pending</small><Trend delta={change(r.escalations.total, prev?.escalations.total)} unit="" goodWhenUp={false} /></article>
        <article><span><PhoneCall aria-hidden="true" />Follow-up calls</span><strong>{r.followUpCalls}</strong><small>Calls the care team made to families</small><Trend delta={change(r.followUpCalls, prev?.followUpCalls)} unit="" /></article>
      </div>
      <div className="report-grid">
        <Panel title="Check-ins by week" hint="Completed and missed scheduled check-ins."><Weekly r={r} /></Panel>
        <Panel title="Risk distribution" hint="How this month’s check-ins were categorised.">{r.risk.total ? <RingBlock value={String(r.risk.total)} caption="check-ins" parts={riskParts(r, { red: RED, amber: AMBER, green: GREEN })} /> : <Nothing>No check-in was received in this month.</Nothing>}</Panel>
        <Panel title="Escalations" hint="From a check-in arriving to the doctor resolving it."><Funnel steps={funnel(r, { rose: ROSE, amber: AMBER, green: GREEN })} /></Panel>
        <Panel title="Most reported concerns" hint="Topics families raised most often."><Rows rows={r.concerns} color={AMBER} empty="No concern was recorded in this month." /></Panel>
      </div>
      <p className="admin-audit-note"><ShieldCheck aria-hidden="true" />Reports show clinic-wide counts only. No baby or caregiver is named in a report or its PDF.</p>
      {history && <HistoryScreen title="Past reports" description="One outcome report for every month since the first Care Plan." onClose={() => setHistory(false)}>
        <ul className="report-history">{months.map(m => <li key={m.key}>
          <div className="report-history-head"><div><h3>{m.label}</h3><span className={`report-status ${m.inProgress ? 'is-live' : ''}`}>{status(m)}</span></div><ReportActions r={m} info={q.data} onView={() => setViewing(m.key)} /></div>
          <dl><div><dt>Newborns</dt><dd>{m.monitored}</dd></div><div><dt>Completion</dt><dd>{show(m.completionRate, '%')}</dd></div><div><dt>Escalations</dt><dd>{m.escalations.total}</dd></div><div><dt>Pending</dt><dd>{m.escalations.pending}</dd></div></dl>
          <Button variant="outline" size="sm" onClick={() => { setMonth(m.key); setHistory(false); }}>Open this month<ChevronRight /></Button>
        </li>)}</ul>
      </HistoryScreen>}
      {doc && <DocumentViewer title={`${doc.label} outcome report`} onClose={() => setViewing('')}><ReportDocument r={doc} info={q.data} /></DocumentViewer>}
    </>}
  </>;
}
