/** Languages Svara can speak. `label` is what caregivers see (and what the Care Plan stores); `name` is given to the voice agent. */
export const SVARA_LANGUAGES = [
  { label: 'English', name: 'English' }, { label: 'हिन्दी', name: 'Hindi' }, { label: 'ಕನ್ನಡ', name: 'Kannada' }, { label: 'தமிழ்', name: 'Tamil' },
  { label: 'తెలుగు', name: 'Telugu' }, { label: 'मराठी', name: 'Marathi' }, { label: 'বাংলা', name: 'Bengali' }, { label: 'ગુજરાતી', name: 'Gujarati' },
  { label: 'മലയാളം', name: 'Malayalam' }, { label: 'ਪੰਜਾਬੀ', name: 'Punjabi' }, { label: 'ଓଡ଼ିଆ', name: 'Odia' },
] as const;
export const SVARA_LANGUAGE_LABELS = SVARA_LANGUAGES.map((l) => l.label) as [string, ...string[]];
/** English name of a stored language label; unknown values are ignored so the agent is never given a made-up language. */
export const languageName = (label: unknown) => SVARA_LANGUAGES.find((l) => l.label === label || l.name === label)?.name ?? '';
