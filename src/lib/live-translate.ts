/**
 * Live translation for interface wording that the saved dictionaries do not cover.
 * Google's free page translator runs inside a hidden same-origin frame (public/translate-frame.html) on a list of
 * phrases, so it never rewrites the app's own screens and React keeps control of them. Each phrase is translated
 * once per browser and then served from a saved copy.
 */
export const LIVE_LANGUAGES = ['te', 'hi'] as const;
export type LiveLanguage = (typeof LIVE_LANGUAGES)[number];
export const isLiveLanguage = (code: string): code is LiveLanguage => (LIVE_LANGUAGES as readonly string[]).includes(code);

const BRAND = /\b(Nayuva AI|Nayuva|Svara|Milan|Lekha|Sutra|Taal)\b/;
const SCRIPT: Record<LiveLanguage, RegExp> = { te: /[\u0C00-\u0C7F]/, hi: /[\u0900-\u097F]/ };
const INDIC = /[\u0900-\u0D7F]/;
const WORD = /[A-Za-z]{2,}/;

const LOCAL_NAMES: Record<LiveLanguage, Record<string, string>> = {
  te: { 'Nayuva AI': 'నయువా AI', Nayuva: 'నయువా', Svara: 'స్వర', Milan: 'మిలన్', Lekha: 'లేఖ', Sutra: 'సూత్ర', Taal: 'తాల్' },
  hi: { 'Nayuva AI': 'नयुवा AI', Nayuva: 'नयुवा', Svara: 'स्वरा', Milan: 'मिलन', Lekha: 'लेखा', Sutra: 'सूत्र', Taal: 'ताल' },
};
/** Product names are never translated, only written in the chosen language's script, so menus hold no English. */
export function localNames(language: string, text: string) {
  if (!isLiveLanguage(language)) return text;
  const names = LOCAL_NAMES[language];
  return text.replace(new RegExp(BRAND.source, 'g'), name => names[name] ?? name);
}

/** One phrase, with outer spaces removed and inner runs of spaces collapsed. */
export const phraseKey = (text: string) => text.trim().replace(/\s+/g, ' ');

/** Splits a phrase into ordinary wording (even positions) and product names that must stay as written (odd positions). */
export const brandParts = (key: string) => key.split(BRAND);

/** Only real English wording is sent for translation: never bare numbers, links, emails, codes or product names alone. */
export function translatable(key: string) {
  if (key.length < 2 || key.length > 1200 || INDIC.test(key)) return false;
  if (/^(https?:\/\/|www\.|mailto:|tel:)\S*$/i.test(key) || /^\S+@\S+\.\S+$/.test(key)) return false;
  if (!/\s/.test(key) && /[\d_=/#]/.test(key)) return false;
  return WORD.test(brandParts(key).filter((_, i) => i % 2 === 0).join(' '));
}

/** A result is kept only when it is written in the chosen language's script, so English or the other language is never saved by mistake. */
export function acceptable(language: LiveLanguage, translated: string) {
  return SCRIPT[language].test(translated);
}

const STORE = 'nayuva-live-translations-';
const KEEP = 2500, WAIT_MS = 12000, BOOT_MS = 20000;
const saved = new Map<LiveLanguage, Map<string, string>>();
const pending = new Map<string, { el: HTMLElement | null; at: number; tries: number }>();
const failed = new Set<string>();
const listeners = new Set<() => void>();
let active: LiveLanguage | '' = '', frameLanguage = '';
let frame: HTMLIFrameElement | null = null, ready = false, unavailable = false, bootAt = 0;
let flushTimer = 0, collectTimer = 0, saveTimer = 0, sweepTimer = 0, bootTimer = 0;

function bucket(language: LiveLanguage) {
  let map = saved.get(language);
  if (!map) {
    map = new Map();
    try {
      const raw = JSON.parse(localStorage.getItem(STORE + language) ?? '{}') as Record<string, unknown>;
      for (const [k, v] of Object.entries(raw)) if (typeof v === 'string') map.set(k, v);
    } catch { /* a damaged saved copy is simply rebuilt */ }
    saved.set(language, map);
  }
  return map;
}
function saveSoon(language: LiveLanguage) {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try { localStorage.setItem(STORE + language, JSON.stringify(Object.fromEntries([...bucket(language)].slice(-KEEP)))); } catch { /* storage full or blocked: translations still work for this visit */ }
  }, 800);
}
const notify = () => listeners.forEach(fn => fn());

/** A translation already known in this browser, if any. */
export const cachedTranslation = (language: LiveLanguage, key: string) => bucket(language).get(key);
/** True when Google's translator could not be reached, so new wording stays in English for now. */
export const liveUnavailable = () => unavailable;
export function onLiveTranslation(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }

/** Forgets every saved translation, so wording from one person's records never stays on a shared device after they leave. */
export function clearLiveTranslations() {
  window.clearTimeout(saveTimer); window.clearTimeout(flushTimer); window.clearTimeout(collectTimer); saved.clear(); failed.clear();
  // Wording still being translated belongs to the person who is leaving, so it is dropped rather than saved later.
  pending.forEach(p => p.el?.remove()); pending.clear();
  try { for (const language of LIVE_LANGUAGES) localStorage.removeItem(STORE + language); } catch { /* storage blocked: nothing was saved */ }
}

/** Chooses the language new phrases are translated into; an empty value (English) stops all requests. */
export function setLiveLanguage(language: LiveLanguage | '') {
  if (language === active) return;
  active = language;
  pending.forEach(p => p.el?.remove()); pending.clear();
  if (unavailable) { unavailable = false; frame?.remove(); frame = null; ready = false; frameLanguage = ''; }
}

/** Asks for one phrase; listeners are told when its translation has arrived. */
export function requestTranslation(key: string) {
  if (!active || unavailable || pending.has(key) || failed.has(`${active}:${key}`)) return;
  pending.set(key, { el: null, at: Date.now(), tries: 0 });
  window.clearTimeout(flushTimer); flushTimer = window.setTimeout(flush, 30);
}

function boot() {
  bootAt = Date.now();
  frame = document.createElement('iframe');
  frame.src = '/translate-frame.html'; frame.title = 'Translation helper'; frame.tabIndex = -1;
  frame.setAttribute('aria-hidden', 'true'); frame.setAttribute('data-no-translate', '');
  // The translator only works on content inside the window, so the frame sits there fully transparent and unclickable.
  frame.style.cssText = 'position:fixed;left:0;top:0;width:min(600px,100vw);height:300px;border:0;opacity:0;pointer-events:none;z-index:-1';
  document.body.appendChild(frame);
  window.clearInterval(bootTimer);
  bootTimer = window.setInterval(() => {
    const doc = frame?.contentDocument, stage = doc?.getElementById('stage'), combo = doc?.querySelector<HTMLSelectElement>('select.goog-te-combo');
    if (stage && combo && combo.options.length > 1) {
      window.clearInterval(bootTimer); ready = true;
      new MutationObserver(() => { window.clearTimeout(collectTimer); collectTimer = window.setTimeout(collect, 40); }).observe(stage, { subtree: true, childList: true, characterData: true });
      flush();
    } else if (Date.now() - bootAt > BOOT_MS) { window.clearInterval(bootTimer); giveUp(); }
  }, 150);
}
function giveUp() { unavailable = true; pending.forEach(p => p.el?.remove()); pending.clear(); notify(); }

function flush() {
  if (!active || !pending.size) return;
  if (!frame) boot();
  const doc = frame?.contentDocument, stage = doc?.getElementById('stage'), combo = doc?.querySelector<HTMLSelectElement>('select.goog-te-combo');
  if (!ready || !doc || !stage || !combo) return;
  if (frameLanguage !== active) {
    stage.replaceChildren(); pending.forEach(p => { p.el = null; });
    combo.value = active; combo.dispatchEvent(new Event('change')); frameLanguage = active;
  }
  for (const [key, p] of pending) {
    if (p.el) continue;
    const el = doc.createElement('div');
    brandParts(key).forEach((part, i) => {
      if (!part) return;
      if (i % 2 === 0) { el.appendChild(doc.createTextNode(part)); return; }
      const name = doc.createElement('span'); name.className = 'notranslate'; name.textContent = part; el.appendChild(name);
    });
    p.el = el; p.at = Date.now(); stage.appendChild(el);
  }
  if (!sweepTimer) sweepTimer = window.setInterval(sweep, 1500);
}

function collect() {
  if (!active) return;
  const language = active; let stored = false, again = false;
  for (const [key, p] of pending) {
    const el = p.el;
    if (!el || !el.querySelector('font')) continue;
    // Wait until every piece of wording in the phrase has been replaced, not only the first.
    if ([...el.childNodes].some(n => n.nodeType === 3 && WORD.test(n.textContent ?? ''))) continue;
    // Product names come back as separate pieces; they are rejoined with spaces so they never run into the next word.
    const translated = phraseKey([...el.childNodes].map(n => n.textContent ?? '').join(' ')).replace(/\s+([,.;:!?।])/g, '$1').replace(/([(“‘])\s+/g, '$1');
    // The translator marks a phrase before it swaps the wording in, so unchanged wording means "not finished yet".
    if (translated === key) continue;
    el.remove();
    if (acceptable(language, translated)) { bucket(language).set(key, translated); pending.delete(key); stored = true; }
    else if (p.tries < 2) { p.tries += 1; p.el = null; again = true; }
    else { pending.delete(key); failed.add(`${language}:${key}`); }
  }
  if (again) { window.clearTimeout(flushTimer); flushTimer = window.setTimeout(flush, 400); }
  if (stored) { saveSoon(language); notify(); }
}

function sweep() {
  const now = Date.now();
  for (const [key, p] of pending) if (p.el && now - p.at > WAIT_MS) { p.el.remove(); pending.delete(key); failed.add(`${active}:${key}`); }
  if (!pending.size) { window.clearInterval(sweepTimer); sweepTimer = 0; }
}
