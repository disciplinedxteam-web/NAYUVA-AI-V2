import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ArrowRight, CalendarX2, MessageCircle, Mic, Phone, PhoneMissed, X } from 'lucide-react';
import { useServerFn } from '@tanstack/react-start';
import { followUpMessage, type MissedProfile } from '@/lib/reminders';
import { logFollowUpCall } from '@/lib/care.functions';

/** Blinking round button for nurses: the five families who most recently missed a Svara check-in or a Milan
 * appointment, what each one missed, and one-tap call, WhatsApp and Taal follow-up. Clicking outside closes it.
 * The list opens in a popover layer so the dashboard widgets can never draw over it. */
export function MissedToggle({ profiles, onTaal }: { profiles: MissedProfile[]; onTaal: () => void }) {
  const [open, setOpen] = useState(false);
  // A tap on Call is documented so the monthly report can count follow-up calls; a failed note never blocks the call.
  const logCall = useServerFn(logFollowUpCall);
  const count = profiles.length, taal = () => { setOpen(false); onTaal(); };
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><button type="button" className={`missed-orb ${count && !open ? 'is-live' : ''}`} aria-label={open ? 'Close missed follow-ups' : `Missed check-ins and appointments${count ? `, ${count} families` : ''}`} >
      {open ? <X /> : <PhoneMissed />}{!open && count > 0 && <span>{count}</span>}
    </button></PopoverTrigger>
    <PopoverContent align="end" sideOffset={10} className="missed-panel" aria-label="Missed check-ins and appointments">
      <header><div><h2>Missed follow-ups</h2><p>The {count === 1 ? 'family' : `${count || 'five'} families`} who most recently missed a Svara check-in or a Milan appointment.</p></div></header>
      {count ? <ul>{profiles.map((p) => <li key={p.babyId} className="missed-item">
        <div className="missed-who"><strong>{p.babyName}</strong><span>{p.caregiverName}{p.phone ? ` · +91 ${p.phone.slice(0, 5)} ${p.phone.slice(5)}` : ''}</span></div>
        <ul className="missed-lapses">{p.lapses.slice(0, 3).map((l) => <li key={l.id}>{l.kind === 'checkin' ? <Mic aria-hidden="true" /> : <CalendarX2 aria-hidden="true" />}<span>{l.text}</span></li>)}
          {p.lapses.length > 3 && <li className="is-more"><span>+ {p.lapses.length - 3} more in Taal</span></li>}</ul>
        <div className="missed-actions">
          {p.phone ? <><a className="missed-cta is-call" href={`tel:+91${p.phone}`} onClick={() => { void logCall({ data: { babyId: p.babyId } }).catch(() => undefined); }}><Phone aria-hidden="true" />Call</a>
            <a className="missed-cta is-wa" href={`https://wa.me/91${p.phone}?text=${encodeURIComponent(followUpMessage(p))}`} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true" />WhatsApp</a></>
            : <span className="missed-cta is-off">No mobile number in the Care Plan</span>}
          <button type="button" className="missed-cta" onClick={taal}>Taal<ArrowRight aria-hidden="true" /></button>
        </div>
      </li>)}</ul> : <p className="missed-empty">Nobody has missed a check-in or an appointment in the last few days.</p>}
      <button type="button" className="missed-all" onClick={taal}>View every family in Taal<ArrowRight aria-hidden="true" /></button>
    </PopoverContent>
  </Popover>;
}
