import { useCallback, useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Ambulance, Check, Hospital as HospitalIcon, Loader2, LocateFixed, MapPin, Navigation, Phone, RotateCcw, Siren, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { findNearestHospital, readAloud } from '@/lib/care.functions';
import { emergencyMessage } from '@/lib/emergency';
import { distanceLabel, type Hospital } from '@/lib/nearest-hospital';
import { speechChunks, type SpeechLanguage } from '@/lib/read-aloud';
import { languageName } from '@/lib/svara-languages';

const tel = (n: string) => 'tel:' + n.replace(/[^\d+]/g, '');
/** Svara's closing words are spoken in the language of the conversation where a voice exists for it, else in English. */
const voiceFor = (label: string): SpeechLanguage => { const n = languageName(label); return n === 'Telugu' ? 'te-IN' : n === 'Hindi' ? 'hi-IN' : 'en-IN'; };

/**
 * Shown when Svara ends a check-in because a Priority danger sign was reported. It speaks Svara's message, finds the
 * nearest hospital from the caregiver's location, and always keeps 108 and the family's own hospital one tap away,
 * so the screen is useful even when location or the hospital search is unavailable.
 */
export function EmergencyCard({ babyName, reasons, sent, settings, speak, language, onRetry, onDone }: { babyName: string; reasons: string[]; sent: 'sending' | 'sent' | 'failed'; settings: Record<string, string>; speak: boolean; language: string; onRetry: () => void; onDone: () => void }) {
  const find = useServerFn(findNearestHospital), say = useServerFn(readAloud);
  const [place, setPlace] = useState<'asking' | 'searching' | 'found' | 'none'>('asking');
  const [blocked, setBlocked] = useState(false);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [talking, setTalking] = useState(false);
  const run = useRef(0), audio = useRef<HTMLAudioElement | null>(null);
  const first = babyName.trim().split(/\s+/)[0] || 'your baby';

  const locate = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setPlace('none'); return; }
    setPlace('asking'); setBlocked(false);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setPlace('searching'); find({ data: { lat: pos.coords.latitude, lng: pos.coords.longitude } }).then((r) => { setHospitals(r.hospitals); setPlace(r.hospitals.length ? 'found' : 'none'); }).catch(() => setPlace('none')); },
      (err) => { setBlocked(err.code === err.PERMISSION_DENIED); setPlace('none'); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [find]);
  useEffect(() => { locate(); }, [locate]);

  const stop = useCallback(() => { run.current++; audio.current?.pause(); audio.current = null; setTalking(false); }, []);
  const talk = useCallback(async () => {
    const id = ++run.current, player = new Audio(), target = voiceFor(language); audio.current = player; setTalking(true);
    try {
      for (const piece of speechChunks([emergencyMessage(babyName, 'web')], 380)) {
        const r = await say({ data: { text: piece, language: target } }); if (id !== run.current) return;
        player.src = `data:audio/wav;base64,${r.audio}`;
        const ended = new Promise<void>((done, fail) => { player.onended = () => done(); player.onerror = () => fail(new Error('audio')); });
        await player.play(); await ended; if (id !== run.current) return;
      }
    } catch { /* the message is also written on the screen */ }
    if (id === run.current) setTalking(false);
  }, [babyName, language, say]);
  useEffect(() => { if (speak) void talk(); return stop; }, [speak, talk, stop]);

  const nearest = hospitals[0], others = hospitals.slice(1);
  const ambulance = settings['ambulanceNumber'] || '108';
  const own = { name: settings['facilityName'] ?? '', address: settings['address'] ?? '', link: settings['mapsLink'] ?? '', phone: settings['emergencyContact'] || settings['careTeamContact'] || '' };

  return <div className="urgent" role="alertdialog" aria-labelledby="urgent-title" aria-describedby="urgent-say">
    <header className="urgent-head">
      <span className="urgent-siren" aria-hidden="true"><Siren /></span>
      <span className="urgent-eyebrow">Urgent</span>
      <h1 id="urgent-title" className="urgent-title">Please take {first} to a hospital now</h1>
      <p id="urgent-say" className="urgent-say">Please do not worry, we are here to help. Svara is finding the nearest hospital for you, and your care team has been informed.</p>
      {reasons.length > 0 && <ul className="urgent-reasons" aria-label="What Svara noted">{reasons.slice(0, 4).map((r) => <li key={r}>{r}</li>)}</ul>}
      {speak && <button type="button" className="urgent-voice" onClick={() => (talking ? stop() : void talk())} aria-pressed={talking}>{talking ? <span className="sutra-listen-bars" aria-hidden="true"><i /><i /><i /></span> : <Volume2 aria-hidden="true" />}{talking ? 'Svara is speaking' : 'Hear Svara again'}</button>}
    </header>

    <section className="urgent-card urgent-nearest" aria-live="polite">
      <h2><MapPin aria-hidden="true" />Nearest hospital to you</h2>
      {(place === 'asking' || place === 'searching') && <div className="urgent-finding"><Loader2 className="animate-spin" aria-hidden="true" /><div><strong>{place === 'asking' ? 'Checking where you are' : 'Finding the nearest hospital'}</strong><span>{place === 'asking' ? 'Please allow location when your phone asks.' : 'This takes a few seconds.'}</span></div></div>}
      {place === 'found' && nearest && <>
        <div className="urgent-place">
          <strong data-no-translate>{nearest.name}</strong>
          <span><b>{distanceLabel(nearest.distanceKm)}</b>{nearest.address && <i data-no-translate> · {nearest.address}</i>}</span>
          {nearest.phone ? <span data-no-translate className="urgent-phone"><Phone aria-hidden="true" />{nearest.phone}</span> : <span className="urgent-muted">No phone number is listed for this hospital.</span>}
        </div>
        <div className="urgent-actions">
          <Button asChild size="lg" className="urgent-go"><a href={nearest.mapsLink} target="_blank" rel="noopener noreferrer"><Navigation />Get directions</a></Button>
          {nearest.phone && <Button asChild size="lg" variant="outline"><a href={tel(nearest.phone)}><Phone />Call hospital</a></Button>}
        </div>
        {others.length > 0 && <ul className="urgent-others" aria-label="Other hospitals nearby">{others.map((h) => <li key={h.name + h.lat}>
          <div><strong data-no-translate>{h.name}</strong><span>{distanceLabel(h.distanceKm)}</span></div>
          <div className="urgent-mini">{h.phone && <a href={tel(h.phone)} aria-label={`Call ${h.name}`}><Phone /></a>}<a href={h.mapsLink} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${h.name}`}><Navigation /></a></div>
        </li>)}</ul>}
      </>}
      {place === 'none' && <div className="urgent-finding is-off"><LocateFixed aria-hidden="true" /><div><strong>{blocked ? 'Location is turned off' : 'We could not find a hospital near you'}</strong><span>{blocked ? 'Allow location for this site, then try again. Until then, use your hospital below or call the ambulance.' : 'Use your hospital below or call the ambulance.'}</span></div><Button type="button" variant="outline" size="sm" onClick={locate}><RotateCcw />Try again</Button></div>}
    </section>

    <a className="urgent-ambulance" href={tel(ambulance)}><Ambulance aria-hidden="true" /><span><strong>Call an ambulance</strong><small data-no-translate>{ambulance}</small></span><Phone aria-hidden="true" /></a>

    {(own.name || own.phone) && <section className="urgent-card urgent-own">
      <h2><HospitalIcon aria-hidden="true" />Your baby’s hospital</h2>
      <div className="urgent-place"><strong data-no-translate>{own.name || 'Your care team'}</strong>{own.address && <span data-no-translate>{own.address}</span>}</div>
      <div className="urgent-actions">
        {own.phone && <Button asChild variant="outline"><a href={tel(own.phone)}><Phone />Call</a></Button>}
        {own.link && <Button asChild variant="outline"><a href={own.link} target="_blank" rel="noopener noreferrer"><Navigation />Directions</a></Button>}
      </div>
    </section>}

    <p className={`urgent-team is-${sent}`} role="status">
      {sent === 'sending' && <><Loader2 className="animate-spin" aria-hidden="true" /><span>Alerting your care team…</span></>}
      {sent === 'sent' && <><Check aria-hidden="true" /><span>Your care team has been alerted. A nurse will see this check-in first.</span></>}
      {sent === 'failed' && <><Siren aria-hidden="true" /><span>We could not alert your care team. Please go to the hospital and try again.</span><Button type="button" size="sm" variant="outline" onClick={onRetry}><RotateCcw />Try again</Button></>}
    </p>
    <p className="urgent-note">Distances are measured in a straight line and hospital details come from OpenStreetMap, so please confirm on the map. If {first} is getting worse, call the ambulance now.</p>
    <Button type="button" variant="ghost" onClick={onDone}>Back to Home</Button>
  </div>;
}
