import { describe, expect, it } from 'vitest';
import { LIMITS, SecurityError, allowedIn, emailName, errorText, readSecurity, securityMessage, signInSchema, validationSentence } from '@/lib/security';
import { hashPassword, verifyPassword, DECOY_HASH } from '@/lib/passwords';

describe('who may open which area', () => {
  it('lets each role into its own area only', () => {
    for (const kind of ['parent', 'nurse', 'doctor', 'admin'] as const) for (const area of ['parent', 'nurse', 'doctor', 'admin'] as const) expect(allowedIn(kind, area)).toBe(kind === area);
  });
  it('lets hospital roles, never a parent, into the staff role page', () => {
    expect(allowedIn('parent', 'staff')).toBe(false);
    for (const kind of ['nurse', 'doctor', 'admin'] as const) expect(allowedIn(kind, 'staff')).toBe(true);
  });
});

describe('refusals sent to the browser', () => {
  it('carries a 403 with the role to return to', () => {
    const text = securityMessage({ status: 403, reason: 'Only nurses can do this.', kind: 'doctor' });
    expect(text.startsWith('Only nurses can do this.')).toBe(true);
    expect(readSecurity(new Error(text))).toEqual({ status: 403, reason: 'Only nurses can do this.', kind: 'doctor' });
  });
  it('carries a 429 with the seconds to wait', () => {
    expect(readSecurity(new Error(securityMessage({ status: 429, reason: 'Too many requests.', retryAfter: 30 })))).toEqual({ status: 429, reason: 'Too many requests.', retryAfter: 30 });
  });
  it('treats an ordinary error as no refusal', () => {
    expect(readSecurity(new Error('Your changes could not be saved.'))).toBeNull();
    expect(errorText(new Error('Your changes could not be saved.'), 'x')).toBe('Your changes could not be saved.');
  });
  it('shows people the sentence without the status tag', () => {
    const e = new SecurityError({ status: 401, reason: 'Wrong email or password.' });
    expect(e.message).toBe('Wrong email or password.');
    expect(readSecurity(e)?.status).toBe(401);
    expect(errorText(new Error(securityMessage({ status: 403, reason: 'Only nurses can do this.', kind: 'doctor' })), 'x')).toBe('Only nurses can do this.');
  });
  it('turns a failed input check into one plain sentence', () => {
    expect(validationSentence(new Error(JSON.stringify([{ message: 'Enter a valid email address', path: ['email'] }])))).toBe('Enter a valid email address');
    expect(validationSentence(new Error('Something else'))).toBeNull();
    expect(errorText(new Error('[{"message":"x"}]'), 'Please try again.')).toBe('Please try again.');
  });
});

describe('request limits', () => {
  it('pauses sign-in on the fifth wrong password inside a minute, for 30 seconds', () => {
    expect(LIMITS.loginFailures).toEqual({ limit: 4, window: 60, block: 30 });
  });
  it('pauses every limit for 30 seconds', () => { for (const rule of Object.values(LIMITS)) expect(rule.block).toBe(30); });
});

describe('sign-in input', () => {
  it('accepts an email in any letter case and trims it', () => {
    expect(signInSchema.parse({ email: '  Shalini@Nayuva.Health ', password: 'x' }).email).toBe('shalini@nayuva.health');
  });
  it('rejects a missing password, a bad email and oversized input', () => {
    expect(signInSchema.safeParse({ email: 'shalini@nayuva.health', password: '' }).success).toBe(false);
    expect(signInSchema.safeParse({ email: 'not-an-email', password: 'x' }).success).toBe(false);
    expect(signInSchema.safeParse({ email: 'a@b.co', password: 'x'.repeat(201) }).success).toBe(false);
  });
});

describe('passwords', () => {
  it('stores a salted hash, never the password', async () => {
    const a = await hashPassword('Nayuva@2026'), b = await hashPassword('Nayuva@2026');
    expect(a).not.toContain('Nayuva@2026');
    expect(a).not.toBe(b);
    expect(a.startsWith('pbkdf2-sha256$100000$')).toBe(true);
  });
  it('accepts only the exact password', async () => {
    const stored = await hashPassword('Nayuva@2026');
    expect(await verifyPassword('Nayuva@2026', stored)).toBe(true);
    expect(await verifyPassword('nayuva@2026', stored)).toBe(false);
    expect(await verifyPassword('', stored)).toBe(false);
  });
  it('never accepts a broken or decoy hash', async () => {
    expect(await verifyPassword('Nayuva@2026', DECOY_HASH)).toBe(false);
    expect(await verifyPassword('x', 'plain-text')).toBe(false);
    expect(await verifyPassword('x', 'pbkdf2-sha256$999999999$AAAA$AAAA')).toBe(false);
  });
});

describe('login email for a new profile', () => {
  it('uses the first name, with dr. for doctors', () => {
    expect(emailName('Anita George')).toBe('anita');
    expect(emailName('Dr. Neha Kapoor', true)).toBe('dr.neha');
    expect(emailName('  ')).toBe('user');
  });
});
