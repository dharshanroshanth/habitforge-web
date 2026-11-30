import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from '../src/lib/auth.js';
import { computeStreak } from '../src/lib/habits.js';
import { normalizeDatabaseUrl } from '../src/lib/db.js';
import { handleApiError, rejectCrossOrigin } from '../src/lib/http.js';
import { FixedWindowRateLimiter, getClientIp } from '../src/lib/rate-limit.js';
import {
  CreateHabitSchema,
  RegisterSchema,
  UpdateHabitSchema,
  parseHabitId,
} from '../src/lib/validation.js';

describe('auth, streak & validation unit tests', () => {
  it('hashes and verifies passwords with scrypt', async () => {
    const hash = await hashPassword('StrongPass!123');
    expect(hash).toContain(':');
    expect(await verifyPassword('StrongPass!123', hash)).toBe(true);
    expect(await verifyPassword('wrong-pass', hash)).toBe(false);
    expect(await verifyPassword('StrongPass!123', 'malformed')).toBe(false);
  });

  it('signs, verifies, and rejects tampered or expired session tokens', () => {
    const secret = 'test-secret-with-plenty-of-entropy-123';
    const token = signSessionToken({ id: 42, email: 'a@b.com', name: 'A' }, secret, 1_000_000);
    const parsed = verifySessionToken(token, secret, 1_000_100);
    expect(parsed?.userId).toBe(42);
    expect(parsed?.email).toBe('a@b.com');

    // Tampered payload rejected
    const [payload, sig] = token.split('.');
    expect(verifySessionToken(`${payload}x.${sig}`, secret, 1_000_100)).toBeNull();
    // Wrong secret rejected
    expect(verifySessionToken(token, 'other-secret-value-123456', 1_000_100)).toBeNull();
    // Expired token rejected
    expect(verifySessionToken(token, secret, 2_000_000)).toBeNull();
  });

  it('computes streaks accurately for today, yesterday grace, and gaps', () => {
    expect(computeStreak([], '2026-11-29')).toBe(0);
    expect(computeStreak(['2026-11-29', '2026-11-28', '2026-11-27'], '2026-11-29')).toBe(3);
    // Yesterday completed, today not yet completed still keeps active streak
    expect(computeStreak(['2026-11-28', '2026-11-27'], '2026-11-29')).toBe(2);
    // Two-day gap breaks streak
    expect(computeStreak(['2026-11-26', '2026-11-25'], '2026-11-29')).toBe(0);
  });

  it('validates registration and habit schemas', () => {
    expect(
      RegisterSchema.parse({ email: ' User@Example.com ', name: 'Alex', password: 'Password123' })
        .email,
    ).toBe('user@example.com');
    expect(() =>
      RegisterSchema.parse({ email: 'bad', name: 'Alex', password: 'Password123' }),
    ).toThrow();
    expect(() =>
      CreateHabitSchema.parse({ title: 'X', cadence: 'daily', targetMinutes: 20 }),
    ).toThrow();
    expect(UpdateHabitSchema.parse({ title: 'Updated habit' })).toEqual({
      title: 'Updated habit',
    });
    expect(() => UpdateHabitSchema.parse({})).toThrow();
    expect(parseHabitId('12')).toBe(12);
    expect(parseHabitId('-1')).toBeNull();
    expect(parseHabitId('abc')).toBeNull();
  });

  it('enforces per-IP fixed-window auth rate limiting cleanly', () => {
    const limiter = new FixedWindowRateLimiter(60_000, 2);
    expect(limiter.check('login:1.2.3.4', 1_000).allowed).toBe(true);
    expect(limiter.check('login:1.2.3.4', 2_000).allowed).toBe(true);
    const blocked = limiter.check('login:1.2.3.4', 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    // Different IP still allowed and window resets after 60s
    expect(limiter.check('login:9.9.9.9', 3_000).allowed).toBe(true);
    expect(limiter.check('login:1.2.3.4', 61_001).allowed).toBe(true);

    const req = new Request('https://example.com', {
      headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' },
    });
    expect(getClientIp(req)).toBe('203.0.113.5');
  });

  it('normalizes remote sslmode, rejects cross-origin mutations, and returns 400 on bad JSON', async () => {
    expect(
      normalizeDatabaseUrl('postgresql://u:p@ep-cool.neon.tech/neondb?sslmode=require'),
    ).toBe('postgresql://u:p@ep-cool.neon.tech/neondb?sslmode=verify-full');
    expect(normalizeDatabaseUrl('postgresql://u:p@127.0.0.1:5432/db?sslmode=require')).toBe(
      'postgresql://u:p@127.0.0.1:5432/db?sslmode=require',
    );

    const sameOriginReq = new Request('https://app.example.com/api/habits', {
      method: 'POST',
      headers: { host: 'app.example.com', origin: 'https://app.example.com' },
    });
    expect(rejectCrossOrigin(sameOriginReq)).toBeNull();

    const crossOriginReq = new Request('https://app.example.com/api/habits', {
      method: 'POST',
      headers: { host: 'app.example.com', origin: 'https://evil.example.com' },
    });
    expect(rejectCrossOrigin(crossOriginReq)?.status).toBe(403);

    const badJsonRes = handleApiError(new SyntaxError('Unexpected token'));
    expect(badJsonRes.status).toBe(400);
  });
});
