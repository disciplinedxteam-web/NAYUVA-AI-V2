/**
 * The caregiver guide: five short steps shown before the dashboard.
 * Nothing is stored. It shows once per page load and again after every sign-in, so closing it keeps it away while the
 * person moves around, and reloading the site or signing in again brings it back.
 */
export const GUIDE_STEPS = [
  { key: 'welcome', label: 'Welcome', title: 'Welcome to Nayuva', text: 'Your baby’s care team stays with you at home. Here is how it works, in five short steps.' },
  { key: 'svara', label: 'Svara', title: 'Talk to Svara every day', text: 'Open Svara and tap Start Check-in. Answer a few questions by voice, in your own language.' },
  { key: 'health-card', label: 'Health card', title: 'Check your health card', text: 'Your answers become a health card. Read it and send it, so your care team can check on your baby every day.' },
  { key: 'milan', label: 'Milan', title: 'Keep every visit in Milan', text: 'See your next appointment, confirm it or ask for a new time. Each visit is saved as a clear summary.' },
  { key: 'sutra', label: 'Sutra', title: 'Ask Sutra anything', text: 'Sutra keeps every check-in and visit summary together. Ask a question to find what you need.' },
] as const;
export type GuideStep = (typeof GUIDE_STEPS)[number];

let seen = false;
/** True until the guide has been finished or closed during this page load. */
export const guideDue = () => !seen;
export const markGuideSeen = () => { seen = true; };
/** Called on every successful sign-in, so the next dashboard visit starts with the guide. */
export const resetGuide = () => { seen = false; };
