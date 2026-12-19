import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CalendarX2, MessageCircle, Mic, Phone, PhoneMissed, X } from 'lucide-react';
import { followUpMessage, type MissedProfile } from '@/lib/reminders';

/** Blinking round button for nurses: the five families who most recently missed a Svara check-in or a Milan
 * appointment, what each one missed, and one-tap call, WhatsApp and Taal follow-up. Clicking outside closes it. */
export function MissedToggle({ profiles, onTaal }: { profiles: MissedProfile[]; onTaal: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const count = profiles.length, taal = () => { setOpen(false); onTaal(); };
  return <div ref={ref} className={`missed-toggle ${open ? 'is-open' : ''}`}>
    <button type="button" className={`missed-orb ${count ? 'is-live' : ''}`} aria-expanded={open} aria-label={open ? 'Close missed follow-ups' : `Missed check-ins and appointments${count ? `, ${count} families` : ''}`} onClick={() => setOpen((v) => !v)}>
      {open ? <X /> : <PhoneMissed />}{!open && count > 0 && <span>{count}</span>}
    </button>
    {open && <section className="missed-panel" aria-label="Missed check-ins and appointments">
      <header><div><h2>Missed follow-ups</h2><p>The {count === 1 ? 'family' : `${count || 'five'} families`} who most recently missed a Svara check-in or a Milan appointment.</p></div></header>
      {count ? <ul>{profiles.map((p) => <li key={p.babyId} className="missed-item">
        <div className="missed-who"><strong>{p.babyName}</strong><span>{p.caregiverName}{p.phone ? ` · +91 ${p.phone.slice(0, 5)} ${p.phone.slice(5)}` : ''}</span></div>
        <ul className="missed-lapses">{p.lapses.slice(0, 3).map((l) => <li key={l.id}>{l.kind === 'checkin' ? <Mic aria-hidden="true" /> : <CalendarX2 aria-hidden="true" />}<span>{l.text}</span></li>)}
          {p.lapses.length > 3 && <li className="is-more"><span>+ {p.lapses.length - 3} more in Taal</span></li>}</ul>
        <div className="missed-actions">
          {p.phone ? <><a className="missed-cta is-call" href={`tel:+91${p.phone}`}><Phone aria-hidden="true" />Call</a>
            <a className="missed-cta is-wa" href={`https://wa.me/91${p.phone}?text=${encodeURIComponent(followUpMessage(p))}`} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" />WhatsApp</a></>
            : <span className="missed-cta is-off">No mobile number in the Care Plan</span>}
          <button type="button" className="missed-cta" onClick={taal}>Taal<ArrowRight aria-hidden="true" /></button>
        </div>
      </li>)}</ul> : <p className="missed-empty">Nobody has missed a check-in or an appointment in the last few days.</p>}
      <button type="button" className="missed-all" onClick={taal}>View every family in Taal<ArrowRight aria-hidden="true" /></button>
    </section>}
  </div>;
}
