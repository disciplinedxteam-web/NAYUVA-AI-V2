import { useState } from 'react';
import { CalendarClock, CalendarDays, MapPin, Stethoscope, Video } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import type { AppointmentNotice } from '@/lib/reminders';

/** Reminder card a family sees on every visit to the dashboard while an appointment is today or tomorrow.
 * Closing it lasts only until the page is opened again, so the appointment cannot be overlooked. */
export function AppointmentPopup({ baby, doctor, notices, onMilan }: { baby: string; doctor: string; notices: AppointmentNotice[]; onMilan: () => void }) {
  const [open, setOpen] = useState(true);
  const first = notices[0];
  if (!first) return null;
  const name = baby.split(' ')[0] ?? baby;
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogContent className="appt-popup">
      <DialogHeader>
        <span className="appt-popup-icon" aria-hidden="true"><CalendarClock /></span>
        <DialogTitle>{name}’s appointment is {first.label}</DialogTitle>
        <DialogDescription>{notices.length > 1 ? `${name} has ${notices.length} appointments coming up.` : `A reminder from ${name}’s care team so the visit is not missed.`}</DialogDescription>
      </DialogHeader>
      {notices.map((n) => <article key={n.id} className="appt-popup-card">
        <p className="appt-popup-when"><b>{n.label === 'today' ? 'Today' : 'Tomorrow'}</b> · {n.time}</p>
        <dl>
          <div><dt><CalendarDays aria-hidden="true" />Date</dt><dd>{n.date}</dd></div>
          <div><dt>{n.online ? <Video aria-hidden="true" /> : <MapPin aria-hidden="true" />}Where</dt><dd>{n.online ? 'Online video visit, from this app' : n.place || 'At the hospital'}</dd></div>
          <div><dt><Stethoscope aria-hidden="true" />With</dt><dd>{doctor} · {n.reason}</dd></div>
        </dl>
        <p className="appt-popup-todo">{n.online
          ? `Open Milan a few minutes before ${n.time} and tap Join. Keep ${name} with you and sit somewhere quiet with a good connection.`
          : `Please reach about ten minutes before ${n.time}. Bring ${name}, the discharge papers and the vaccination card.`}
          {n.status === 'Confirmed' ? '' : ' If you cannot come, ask for a new time in Milan.'}</p>
      </article>)}
      <div className="appt-popup-actions"><Button variant="ghost" onClick={() => setOpen(false)}>Got it</Button><Button onClick={() => { setOpen(false); onMilan(); }}><CalendarDays />Open Milan</Button></div>
    </DialogContent>
  </Dialog>;
}
