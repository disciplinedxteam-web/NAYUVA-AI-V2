// The full-screen notice for a refused request: 403 (wrong role) counts down and returns the person to their own
// dashboard; 429 (too many requests) counts down and lets them carry on. Mounted once, above every page.
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Gauge, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SECURITY_EVENT } from '@/lib/security-events';
import { kindLabel, type SecurityNotice } from '@/lib/security';
import { useGoHome } from './session';

const FORBIDDEN_SECONDS = 5;
export function SecurityScreen() {
  const [notice, setNotice] = useState<SecurityNotice | null>(null); const [left, setLeft] = useState(0); const [total, setTotal] = useState(1);
  const goHome = useGoHome(), qc = useQueryClient(); const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const on = (e: Event) => { const n = (e as CustomEvent<SecurityNotice>).detail;
      setNotice(cur => {
        // A 403 already on screen keeps its countdown; a repeated 429 only ever lengthens the wait.
        if (cur?.status === 403) return cur;
        const seconds = n.status === 403 ? FORBIDDEN_SECONDS : Math.max(1, n.retryAfter ?? 30);
        if (cur?.status === 429 && n.status === 429) { setLeft(l => Math.max(l, seconds)); return cur; }
        setLeft(seconds); setTotal(seconds); return n;
      }); };
    window.addEventListener(SECURITY_EVENT, on); return () => window.removeEventListener(SECURITY_EVENT, on);
  }, []);
  const open = notice !== null;
  useEffect(() => { if (!open) return; button.current?.focus(); const t = window.setInterval(() => setLeft(l => Math.max(0, l - 1)), 1000); return () => window.clearInterval(t); }, [open]);
  const finish = () => { const n = notice; setNotice(null); if (!n) return;
    if (n.status === 403) { qc.clear(); if (n.kind) void goHome(n.kind, true); else window.location.assign('/'); }
    else void qc.invalidateQueries(); };
  useEffect(() => { if (open && left === 0) finish(); }, [open, left]);
  if (!notice) return null;
  const forbidden = notice.status === 403; const Icon = forbidden ? ShieldAlert : Gauge;
  const where = notice.kind ? `your ${kindLabel[notice.kind].toLowerCase()} dashboard` : 'the website';
  return <div className={`security-screen ${forbidden ? 'is-forbidden' : 'is-limited'}`} role="alertdialog" aria-modal="true" aria-labelledby="security-title" aria-describedby="security-reason">
    <div className="security-card">
      <span className="security-icon"><Icon aria-hidden="true" /></span>
      <p className="security-code">HTTP {notice.status} · {forbidden ? 'Access denied' : 'Too many requests'}</p>
      <h1 id="security-title">{forbidden ? 'This area is not for your role' : 'Please slow down for a moment'}</h1>
      <p id="security-reason" className="security-reason">{notice.reason}</p>
      <div className="security-timer" role="timer" aria-live="off"><strong>{left}</strong><span>second{left === 1 ? '' : 's'}</span></div>
      <div className="security-bar" aria-hidden="true"><i style={{ width: `${Math.max(0, Math.min(100, left / total * 100))}%` }} /></div>
      <p className="security-next" aria-live="polite">{forbidden ? `Taking you back to ${where}.` : 'This screen closes by itself and you can carry on.'}</p>
      {forbidden && <Button ref={button} onClick={finish}>Go to {where} now</Button>}
    </div>
  </div>;
}
