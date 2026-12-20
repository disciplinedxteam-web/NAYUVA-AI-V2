// Browser-safe security rules shared by the login pages, the 403 / 429 screens and the server checks.
import { z } from 'zod';

export type AccountKind = 'parent' | 'nurse' | 'doctor' | 'admin';
/** An area of the app: one of the four roles, or "staff" for the page any hospital role may open. */
export type Area = AccountKind | 'staff';
export const areas = ['parent', 'nurse', 'doctor', 'admin', 'staff'] as const;
export const kindLabel: Record<AccountKind, string> = { parent: 'Parent', nurse: 'Nurse', doctor: 'Doctor', admin: 'Hospital Admin' };
export const areaLabel: Record<Area, string> = { parent: 'parent', nurse: 'nurse', doctor: 'doctor', admin: 'hospital admin', staff: 'hospital staff' };

/** A role opens only its own area; the staff role chooser is open to any hospital role, never to a parent. */
export function allowedIn(kind: AccountKind, area: Area) { return area === 'staff' ? kind !== 'parent' : kind === area; }

/** Every demo account shares this password so a demo never depends on remembering 19 of them. Only its hash is stored. */
export const DEMO_PASSWORD = 'Nayuva@2026';
export const signInSchema = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address').max(200), password: z.string().min(1, 'Enter your password').max(200) });

/** Requests allowed per window (seconds) before a pause (seconds). */
export type LimitRule = { limit: number; window: number; block: number };
export const LIMITS = {
  /** Everything a signed-in person does, per session. */
  general: { limit: 240, window: 60, block: 30 },
  /** Pages anyone can open without signing in, per visitor. */
  visitor: { limit: 120, window: 60, block: 30 },
  /** Wrong passwords: the fifth one inside a minute pauses sign-in. */
  loginFailures: { limit: 4, window: 60, block: 30 },
  /** AI answers and voice calls cost real money, so they are tighter. */
  assistant: { limit: 20, window: 60, block: 30 },
  calls: { limit: 6, window: 60, block: 30 },
  /** Read aloud: a long document is about twenty short pieces, so a few documents a minute read through. */
  speech: { limit: 80, window: 60, block: 30 },
  /** The safety check that runs after each answer during a Svara conversation, and the nearest-hospital search. */
  screening: { limit: 40, window: 60, block: 30 },
  places: { limit: 10, window: 60, block: 30 },
  /** Requests from the voice agent for one check-in. */
  voiceTool: { limit: 120, window: 60, block: 30 },
  /** The "test the request limit" button on the login page. */
  probe: { limit: 5, window: 30, block: 30 },
} as const satisfies Record<string, LimitRule>;

export type SecurityStatus = 400 | 401 | 403 | 429;
export type SecurityNotice = { status: SecurityStatus; reason: string; kind?: AccountKind; retryAfter?: number };
const TAG = /\s*\[HTTP (400|401|403|429)(?: role=(parent|nurse|doctor|admin))?(?: wait=(\d{1,4}))?\]$/;

/** The error text sent to the browser: a plain sentence first, so it still reads well wherever it is shown. */
export function securityMessage(n: SecurityNotice) {
  return `${n.reason.replace(TAG, '')} [HTTP ${n.status}${n.kind ? ` role=${n.kind}` : ''}${n.retryAfter ? ` wait=${n.retryAfter}` : ''}]`;
}
/** What the browser hands to a screen after a refusal: the plain sentence as the message, the details alongside. */
export class SecurityError extends Error {
  readonly notice: SecurityNotice;
  constructor(notice: SecurityNotice) { super(notice.reason); this.name = 'SecurityError'; this.notice = notice; }
}
export function readSecurity(error: unknown): SecurityNotice | null {
  if (error instanceof SecurityError) return error.notice;
  const text = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const m = TAG.exec(text); if (!m) return null;
  const notice: SecurityNotice = { status: Number(m[1]) as SecurityStatus, reason: text.replace(TAG, '') };
  if (m[2]) notice.kind = m[2] as AccountKind;
  if (m[3]) notice.retryAfter = Number(m[3]);
  return notice;
}
/** The sentence to show a person, without the status tag. */
export function errorText(error: unknown, fallback: string) {
  return readSecurity(error)?.reason ?? (error instanceof Error && error.message && !error.message.trimStart().startsWith('[') ? error.message : fallback);
}

/** A failed input check arrives as a list of issues; turn it into one plain sentence, or null when the error is something else. */
export function validationSentence(error: unknown): string | null {
  const text = error instanceof Error ? error.message : '';
  if (!text.trimStart().startsWith('[')) return null;
  try {
    const issues: unknown = JSON.parse(text);
    if (!Array.isArray(issues) || !issues.length) return null;
    const first = issues[0] as { message?: unknown } | null;
    return typeof first?.message === 'string' && first.message ? first.message : 'Please check what you entered.';
  } catch { return null; }
}

/** Login email for a new profile: first name in lower case, "dr." in front for doctors. */
export function emailName(name: string, doctor = false) {
  const first = name.replace(/^dr\.?\s+/i, '').trim().split(/\s+/)[0] ?? '';
  const slug = first.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '') || 'user';
  return `${doctor ? 'dr.' : ''}${slug}`.slice(0, 40);
}
export const EMAIL_DOMAIN = 'nayuva.health';

/** Sign-ins, refusals and pauses: the security side of the audit log. */
export const securityActions: readonly string[] = ['Signed in', 'Signed out', 'Failed sign-in', 'Sign-in paused', 'Access denied'];
