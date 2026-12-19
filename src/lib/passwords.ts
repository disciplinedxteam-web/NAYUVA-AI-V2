// Password hashing with Web Crypto (PBKDF2-SHA256, random salt per account). Only the hash is ever stored; the password is never saved or logged.
const ITERATIONS = 100_000; // the most the hosting runtime allows
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function derive(password: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256));
}
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2-sha256$${ITERATIONS}$${b64(salt)}$${b64(await derive(password, salt, ITERATIONS))}`;
}
/** Constant-time check, so a wrong guess learns nothing from how long the answer took. */
export async function verifyPassword(password: string, stored: string) {
  const [scheme, rounds, salt, expected] = stored.split('$');
  const iterations = Number(rounds);
  if (scheme !== 'pbkdf2-sha256' || !salt || !expected || !Number.isInteger(iterations) || iterations < 1 || iterations > ITERATIONS) return false;
  let want: Uint8Array, got: Uint8Array;
  try { want = unb64(expected); got = await derive(password, unb64(salt), iterations); } catch { return false; }
  if (want.length !== got.length) return false;
  let diff = 0; for (let i = 0; i < got.length; i++) diff |= (got[i] ?? 0) ^ (want[i] ?? 0);
  return diff === 0;
}
/** A fixed hash of a random value, checked when no account matches so unknown emails take as long as known ones. */
export const DECOY_HASH = 'pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
