// Browser-safe hand-off between any refused server action and the full-screen security notice.
import { SecurityError, readSecurity, type SecurityNotice } from './security';
export const SECURITY_EVENT = 'nayuva:security';
/**
 * Called for every failed server action in the browser. A wrong role (403) or too many requests (429) is shown
 * full-screen; every refusal is re-thrown as a SecurityError so screens show the plain sentence, never the status tag.
 */
export function announceSecurity(error: unknown): unknown {
  const notice = readSecurity(error);
  if (!notice) return error;
  if (typeof window !== 'undefined' && (notice.status === 403 || notice.status === 429)) window.dispatchEvent(new CustomEvent<SecurityNotice>(SECURITY_EVENT, { detail: notice }));
  return new SecurityError(notice);
}
