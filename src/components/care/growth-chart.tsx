import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { LineChart, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { GlassToggle } from '@/components/ui/glass-toggle';
import { addWeight, getGrowth } from '@/lib/care.functions';
import { SD_KEYS, WHO_WEIGHT, nearestReference, referenceSex, type GrowthSex, type WeightPoint } from '@/lib/growth-data';

const W = 760, H = 400, PAD = { l: 46, r: 62, t: 14, b: 38 };
const Y_MIN = 1.5, Y_MAX = 7.5;
const x = (day: number) => PAD.l + (day / 42) * (W - PAD.l - PAD.r);
const y = (kg: number) => PAD.t + (1 - (Math.min(Y_MAX, Math.max(Y_MIN, kg)) - Y_MIN) / (Y_MAX - Y_MIN)) * (H - PAD.t - PAD.b);
const path = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? 'L' : 'M'}${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join(' ');
const longDate = (d: string) => new Date(`${d}T00:00:00+05:30`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** WHO weight-for-age reference curves (birth to 42 days) with the baby's recorded weights. Browser-safe SVG, no external calls.
 * Only recorded measurements are plotted; the reference curves join the weekly WHO values with straight lines. */
export function GrowthChart({ sex, points }: { sex: GrowthSex; points: WeightPoint[] }) {
  const rows = WHO_WEIGHT[sex];
  const shown = points.filter((p) => p.day <= 42), later = points.length - shown.length;
  const [active, setActive] = useState<number | null>(null);
  const focus = shown[active ?? shown.length - 1];
  const ref = focus ? nearestReference(sex, focus.day) : null;
  return <div className="growth-chart">
    <div className="growth-plot">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Weight-for-age chart, ${sex}, birth to 42 days, with ${shown.length} recorded ${shown.length === 1 ? 'weight' : 'weights'}`}>
        {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} className={`growth-band b${i}`} d={`${path(rows.map((r) => [r.day, r.values[i]!]))} ${rows.slice().reverse().map((r) => `L${x(r.day).toFixed(1)} ${y(r.values[i + 1]!).toFixed(1)}`).join(' ')} Z`} />)}
        {[2, 3, 4, 5, 6, 7].map((kg) => <g key={kg}><line className="growth-grid" x1={PAD.l} x2={W - PAD.r} y1={y(kg)} y2={y(kg)} /><text className="growth-axis" x={PAD.l - 8} y={y(kg) + 4} textAnchor="end">{kg}</text></g>)}
        {rows.map((r) => <g key={r.day}><line className="growth-grid" x1={x(r.day)} x2={x(r.day)} y1={PAD.t} y2={H - PAD.b} /><text className="growth-axis" x={x(r.day)} y={H - PAD.b + 16} textAnchor="middle">{r.day}</text></g>)}
        <text className="growth-axis-title" x={(PAD.l + W - PAD.r) / 2} y={H - 4} textAnchor="middle">Age in days</text>
        <text className="growth-axis-title" transform={`translate(12 ${(PAD.t + H - PAD.b) / 2}) rotate(-90)`} textAnchor="middle">Weight (kg)</text>
        {SD_KEYS.map((k, i) => <g key={k}><path className={`growth-ref ${i === 3 ? 'is-median' : ''}`} d={path(rows.map((r) => [r.day, r.values[i]!]))} /><text className={`growth-ref-label ${i === 3 ? 'is-median' : ''}`} x={W - PAD.r + 6} y={y(rows.at(-1)!.values[i]!) + 4}>{k}</text></g>)}
        {shown.length > 1 && <path className="growth-baby" d={path(shown.map((p) => [p.day, p.kg]))} />}
        {shown.map((p, i) => { const latest = i === shown.length - 1; return <g key={`${p.date}-${p.source}`} tabIndex={0} role="button" aria-label={`${longDate(p.date)}, day ${p.day}, ${p.kg} kg, ${p.source}`} className="growth-point-hit" onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onMouseLeave={() => setActive(null)} onBlur={() => setActive(null)}>
          {latest && <circle className="growth-pulse" cx={x(p.day)} cy={y(p.kg)} r={11} />}
          <circle className={`growth-point ${latest ? 'is-latest' : ''} ${active === i ? 'is-active' : ''}`} cx={x(p.day)} cy={y(p.kg)} r={latest ? 6 : 4.5} />
          <circle cx={x(p.day)} cy={y(p.kg)} r={14} fill="transparent" />
        </g>; })}
      </svg>
      {focus && <div className="growth-tip" role="status" style={{ left: `${(x(focus.day) / W) * 100}%`, top: `${(y(focus.kg) / H) * 100}%` }} data-side={focus.day > 30 ? 'left' : 'right'}>
        <strong>{focus.kg} kg</strong><span>{longDate(focus.date)} · Day {focus.day}</span><span>{focus.source}</span>
      </div>}
    </div>
    <div className="growth-legend">
      <span><i className="lg-baby" />Recorded weight</span><span><i className="lg-median" />WHO median (reference, not a target)</span><span><i className="lg-band" />−3 SD to +3 SD</span>
    </div>
    {focus && ref ? <dl className="growth-compare">
      <div><dt>{active === null ? 'Latest recorded weight' : 'Selected measurement'}</dt><dd>{focus.kg} kg <small>{longDate(focus.date)} · Day {focus.day} · {focus.source}</small></dd></div>
      <div><dt>WHO median, day {ref.day} reference</dt><dd>{ref.values[3]} kg <small>Range −2 SD to +2 SD: {ref.values[1]}–{ref.values[5]} kg</small></dd></div>
    </dl> : <p className="growth-empty">No weight has been recorded yet. Weights appear here when the caregiver tells Svara the baby’s weight and the date it was measured, or the care team records one.</p>}
    {later > 0 && <p className="growth-note">{later} later {later === 1 ? 'measurement is' : 'measurements are'} after day 42 and outside this chart.</p>}
    <p className="growth-note">Reference: WHO Child Growth Standards, weight-for-age, weekly values from birth to 42 days. Only recorded weights are plotted; nothing is estimated between them.</p>
  </div>;
}

/** Chart icon that opens one baby's growth chart. Families and the care team can view; only the care team can add a weight. */
export function GrowthChartButton({ babyId, size = 'icon', disabled = false }: { babyId: string; size?: 'icon' | 'icon-sm'; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant="ghost" size={size} title="Weight growth chart" aria-label="Weight growth chart" disabled={disabled || !babyId} onClick={() => setOpen(true)}><LineChart /></Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="growth-dialog">{open && <GrowthPanel babyId={babyId} />}</DialogContent>
    </Dialog>
  </>;
}

function GrowthPanel({ babyId }: { babyId: string }) {
  const load = useServerFn(getGrowth), save = useServerFn(addWeight), qc = useQueryClient();
  const q = useQuery({ queryKey: ['growth', babyId], queryFn: () => load({ data: { babyId } }) });
  const [choice, setChoice] = useState<GrowthSex>('boys');
  const [date, setDate] = useState(''), [kg, setKg] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const d = q.data, fixed = d ? referenceSex(d.sex) : null, sex = fixed ?? choice;
  async function record(e: React.FormEvent) {
    e.preventDefault(); const value = Number(kg), when = date || d?.today || '';
    if (!(value >= 0.5 && value <= 10)) { setError('Enter the weight in kilograms, between 0.5 and 10.'); return; }
    setBusy(true); setError('');
    try { await save({ data: { babyId, date: when, kg: value } }); setKg(''); await qc.invalidateQueries({ queryKey: ['growth', babyId] }); }
    catch (err) { setError(err instanceof Error ? err.message : 'The weight could not be saved.'); } finally { setBusy(false); }
  }
  return <>
    <DialogTitle>{d ? `${d.babyName}’s weight chart` : 'Weight chart'}</DialogTitle>
    <DialogDescription>{d ? `Recorded weights compared with the WHO reference for ${sex}, birth to 42 days.` : 'Recorded weights compared with the WHO reference.'}</DialogDescription>
    {q.isLoading && <p className="growth-empty"><Loader2 className="animate-spin" /> Loading the chart…</p>}
    {q.isError && <p role="alert" className="growth-error">The chart could not be loaded. Please close and try again.</p>}
    {d && <>
      {!fixed && <GlassToggle label="Reference curves" value={choice} onChange={(v) => setChoice(v as GrowthSex)} options={[{ key: 'boys', label: 'Boys reference' }, { key: 'girls', label: 'Girls reference' }]} />}
      <GrowthChart sex={sex} points={d.points} />
      {d.canRecord && <form className="growth-form" onSubmit={(e) => void record(e)}>
        <label className="care-field"><span>Measurement date</span><input type="date" min={d.dob} max={d.today} value={date || d.today} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="care-field"><span>Weight (kg)</span><input type="number" inputMode="decimal" step="0.01" min="0.5" max="10" placeholder="3.45" value={kg} onChange={(e) => setKg(e.target.value)} /></label>
        <Button type="submit" disabled={busy || !kg}>{busy ? <Loader2 className="animate-spin" /> : <Plus />}Record weight</Button>
        {error && <p role="alert" className="growth-error">{error}</p>}
      </form>}
    </>}
  </>;
}
