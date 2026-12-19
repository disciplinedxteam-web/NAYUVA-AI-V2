import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Languages, ChevronDown, Check } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cachedTranslation, isLiveLanguage, localNames, liveUnavailable, onLiveTranslation, phraseKey, requestTranslation, setLiveLanguage, translatable } from '@/lib/live-translate';

export const languages = [
  { code: 'en', name: 'English' }, { code: 'te', name: 'తెలుగు (Telugu)' }, { code: 'hi', name: 'हिन्दी (Hindi)' },
];
const localeFiles = import.meta.glob<Record<string, string>>('../lib/locales/*.json', { import: 'default' });
const LanguageContext = createContext({ language: 'en', setLanguage: (_language: string) => {}, error: '' });
export function useLanguage() { return useContext(LanguageContext); }

// Typed words, Sutra's own replies (already in the person's language) and anything marked to stay as written are left alone.
const SKIP = 'script,style,noscript,iframe,textarea,code,pre,[contenteditable],[data-no-translate],[translate="no"],.notranslate,.sutra-turn,.profile-results,.profile-selected,.profile-pill,.chat-bubble';
type Kept = { source: string; translated: string };

/** Translates the interface in place: saved dictionaries first, then live translation for any wording they do not hold. */
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState('en'); const [error, setError] = useState('');
  const [loaded, setLoaded] = useState<{ language: string; dictionary: Record<string, string> }>({ language: 'en', dictionary: {} });
  useEffect(() => { const stored = localStorage.getItem('nayuva-language'); if (stored && languages.some(l => l.code === stored)) setLanguageState(stored); }, []);
  useEffect(() => {
    let active = true; setError('');
    if (language === 'en') { setLoaded({ language, dictionary: {} }); return; }
    const load = localeFiles[`../lib/locales/${language}.json`];
    // Without a saved dictionary, live translation still covers every screen.
    if (!load) { setLoaded({ language, dictionary: {} }); return; }
    void load().then(d => { if (active) setLoaded({ language, dictionary: d }); }).catch(() => { if (active) setLoaded({ language, dictionary: {} }); });
    return () => { active = false; };
  }, [language]);
  useEffect(() => {
    document.documentElement.lang = language;
    // Live requests start only once the saved dictionary is in, so nothing it already holds is asked for again.
    const live = loaded.language === language && isLiveLanguage(language) ? language : '';
    setLiveLanguage(live);
    const dictionary = loaded.language === language ? loaded.dictionary : {};
    const originals = new Map<Text, Kept>(); const attributes = new Map<Element, Map<string, Kept>>();
    function translate(source: string) {
      const key = phraseKey(source); if (!key) return source;
      let value = dictionary[key];
      if (value === undefined && live) { value = cachedTranslation(live, key); if (value === undefined && translatable(key)) requestTranslation(key); }
      // A product name on its own is never sent anywhere; it is only written in the chosen script.
      if (value === undefined && live && !translatable(key)) value = key;
      const shown = value && live ? localNames(live, value) : value;
      return shown && shown !== key ? source.replace(source.trim(), () => shown) : source;
    }
    let frame = 0;
    function update() {
      frame = 0; observer.disconnect();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const text = node as Text; const parent = text.parentElement;
        if (parent && !parent.closest(SKIP)) {
          const old = originals.get(text); const source = old && text.data === old.translated ? old.source : text.data;
          const translated = translate(source); if (translated !== text.data) text.data = translated;
          originals.set(text, { source, translated });
        }
        node = walker.nextNode();
      }
      document.querySelectorAll('[placeholder],[aria-label],[title]').forEach(el => {
        if (el.closest(SKIP)) return;
        for (const attr of ['placeholder', 'aria-label', 'title']) {
          const current = el.getAttribute(attr); if (current === null) continue;
          const kept = attributes.get(el) ?? new Map<string, Kept>(); const old = kept.get(attr); const source = old && current === old.translated ? old.source : current; const translated = translate(source);
          if (translated !== current) el.setAttribute(attr, translated); kept.set(attr, { source, translated }); attributes.set(el, kept);
        }
      });
      observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['placeholder', 'aria-label', 'title'] });
    }
    // One pass per frame, before it is painted, however many changes arrive together.
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const observer = new MutationObserver(schedule); update();
    const stop = onLiveTranslation(() => { setError(liveUnavailable() ? 'Translation is unavailable right now. Please try again shortly.' : ''); schedule(); });
    return () => {
      stop(); cancelAnimationFrame(frame); observer.disconnect();
      originals.forEach((v, n) => { if (n.data === v.translated) n.data = v.source; });
      attributes.forEach((map, el) => map.forEach((v, k) => { if (el.getAttribute(k) === v.translated) el.setAttribute(k, v.source); }));
    };
  }, [loaded, language]);
  function setLanguage(code: string) { localStorage.setItem('nayuva-language', code); setLanguageState(code); }
  return <LanguageContext.Provider value={{ language, setLanguage, error }}>{children}</LanguageContext.Provider>;
}

/** The language switch: English, Telugu and Hindi. The choice is remembered on this device. */
export function LanguageMenu() {
  const { language, setLanguage, error } = useLanguage();
  return <div data-no-translate className="language-menu"><DropdownMenu><DropdownMenuTrigger asChild><button type="button" className="pill-trigger" aria-label="Choose language"><span className="pill-glider"><Languages /></span><span className="pill-label">{languages.find(l => l.code === language)?.name ?? 'English'}</span><ChevronDown size={14} /></button></DropdownMenuTrigger><DropdownMenuContent data-no-translate align="end" sideOffset={8} className="nv-select-menu pill-menu">{languages.map(l => <DropdownMenuItem key={l.code} onSelect={() => setLanguage(l.code)}>{l.code === language && <Check />}{l.name}</DropdownMenuItem>)}{error && <p role="status" className="pill-menu-note">{error}</p>}</DropdownMenuContent></DropdownMenu></div>;
}
