import { useCallback, useEffect, useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/language-provider';
import { readAloud } from '@/lib/care.functions';
import { speechChunks, speechLanguage } from '@/lib/read-aloud';

/**
 * Reads a document aloud in the language chosen for the website. The wording is spoken piece by piece, with the next
 * piece prepared while the current one plays; pressing again, changing language or closing the document stops it.
 */
export function ReadAloudButton({ parts, onError }: { parts: () => string[]; onError?: (message: string) => void }) {
  const speak = useServerFn(readAloud), { language } = useLanguage();
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const run = useRef(0), audio = useRef<HTMLAudioElement | null>(null);
  const stop = useCallback(() => { run.current++; audio.current?.pause(); audio.current = null; setState('idle'); }, []);
  useEffect(() => stop, [stop, language]);
  async function start() {
    const chunks = speechChunks(parts()); if (!chunks.length) return;
    const id = ++run.current, target = speechLanguage(language), player = new Audio(); audio.current = player;
    const fetch = (i: number) => { const p = speak({ data: { text: chunks[i] ?? '', language: target } }); p.catch(() => {}); return p; };
    setState('loading'); onError?.('');
    try {
      let next = fetch(0);
      for (let i = 0; i < chunks.length; i++) {
        const piece = await next; if (id !== run.current) return;
        if (i + 1 < chunks.length) next = fetch(i + 1);
        player.src = `data:audio/wav;base64,${piece.audio}`; setState('playing');
        const ended = new Promise<void>((done, fail) => { player.onended = () => done(); player.onerror = () => fail(new Error('The audio could not be played.')); });
        await player.play(); await ended; if (id !== run.current) return;
        if (i + 1 < chunks.length) setState('loading');
      }
      stop();
    } catch (e) { if (id === run.current) { stop(); onError?.(e instanceof Error && e.name !== 'AbortError' && e.name !== 'NotAllowedError' ? e.message : 'The document could not be read aloud. Please try again.'); } }
  }
  const on = state !== 'idle';
  return <Button type="button" variant="ghost" size="icon" className={`doc-read ${on ? 'is-on' : ''}`} data-read-state={state} aria-pressed={on} aria-label={on ? 'Stop reading' : 'Read aloud'} title={on ? 'Stop reading' : 'Read aloud'} onClick={() => on ? stop() : void start()}>
    {state === 'playing' ? <span className="sutra-listen-bars" aria-hidden="true"><i /><i /><i /></span> : state === 'loading' ? <Loader2 className="animate-spin" /> : <Volume2 />}
  </Button>;
}
