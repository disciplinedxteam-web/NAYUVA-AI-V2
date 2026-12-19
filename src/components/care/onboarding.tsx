import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Mic } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LanguageMenu } from '@/components/language-provider';
import { BrandWordmark } from '@/components/brand-wordmark';
import { CharacterVideo } from './character-video';
import { GUIDE_STEPS, type GuideStep } from '@/lib/onboarding';
import logo from '@/assets/nayuva-logo.png.asset.json';

function StepVisual({ step }: { step: GuideStep['key'] }) {
  if (step === 'welcome') return <div className="onb-logo" aria-hidden="true"><img src={logo.url} alt="" /></div>;
  if (step === 'svara') return <div className="onb-voice" aria-hidden="true"><i /><i /><span><Mic /></span></div>;
  return <CharacterVideo clip={step === 'health-card' ? 'svara-writing' : step === 'milan' ? 'milan-writing' : 'sutra-wave'} />;
}

/** Full-page, five-step guide a caregiver sees before the dashboard. Closing it is the caller's job, so nothing is stored here. */
export function Onboarding({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0); const next = useRef<HTMLButtonElement>(null);
  const last = GUIDE_STEPS.length - 1; const step = GUIDE_STEPS[index] ?? GUIDE_STEPS[0];
  useEffect(() => { const before = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = before; }; }, []);
  useEffect(() => { next.current?.focus(); }, [index]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // While the language menu is open the keys belong to it, not to the guide.
      if (e.defaultPrevented || document.querySelector('[role="menu"]')) return;
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') setIndex(i => Math.min(last, i + 1));
      else if (e.key === 'ArrowLeft') setIndex(i => Math.max(0, i - 1));
    };
    document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key);
  }, [onClose, last]);
  return <div className="onboarding" role="dialog" aria-modal="true" aria-labelledby="onb-title">
    <header className="onb-top">
      <span className="onb-brand"><img src={logo.url} alt="" /><BrandWordmark /></span>
      <div className="onb-top-actions"><LanguageMenu /><Button type="button" variant="ghost" className="onb-skip" onClick={onClose}>Skip guide</Button></div>
    </header>
    <div className="onb-body">
      <ol className="onb-steps" aria-label="Guide steps">{GUIDE_STEPS.map((s, i) => <li key={s.key}><button type="button" className={i < index ? 'is-done' : ''} aria-current={i === index ? 'step' : undefined} onClick={() => setIndex(i)}><b data-no-translate>{i < index ? <Check /> : i + 1}</b><span>{s.label}</span></button></li>)}</ol>
      <section className="onb-card">
        <div className="onb-visual" key={`v-${step.key}`}><StepVisual step={step.key} /></div>
        <div className="onb-copy" key={`c-${step.key}`} aria-live="polite">
          <p className="onb-count"><span>Step</span> <span data-no-translate>{index + 1} / {GUIDE_STEPS.length}</span></p>
          <h1 id="onb-title">{step.title}</h1>
          <p className="onb-text">{step.text}</p>
        </div>
      </section>
      <footer className="onb-foot">
        <Button type="button" variant="ghost" disabled={index === 0} onClick={() => setIndex(i => Math.max(0, i - 1))}><ArrowLeft />Back</Button>
        <Button ref={next} type="button" className="onb-next" onClick={() => index === last ? onClose() : setIndex(i => i + 1)}>{index === last ? 'Open my dashboard' : 'Next'}<ArrowRight /></Button>
      </footer>
    </div>
  </div>;
}
