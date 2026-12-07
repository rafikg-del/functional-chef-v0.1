import { describe, expect, it } from 'vitest';
import { clientKey, createRateLimiter } from '../rate-limit';

describe('createRateLimiter', () => {
  it('blocks after the limit and reports Retry-After, then recovers (sliding window)', () => {
    let t = 0;
    const rl = createRateLimiter({ limit: 2, windowMs: 10_000, now: () => t });
    expect(rl.check('a').ok).toBe(true);
    t = 4_000;
    expect(rl.check('a').ok).toBe(true);
    t = 5_000;
    expect(rl.check('a')).toEqual({ ok: false, retryAfterSeconds: 5 });
    expect(rl.check('b').ok).toBe(true); // keys are independent
    t = 10_000; // first hit left the window
    expect(rl.check('a').ok).toBe(true);
    expect(rl.check('a').ok).toBe(false);
  });
});

describe('clientKey', () => {
  const h = (o: Record<string, string>) => new Headers(o);
  it('prefers first x-forwarded-for entry, then x-real-ip, then unknown', () => {
    expect(clientKey(h({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2', 'x-real-ip': '3.3.3.3' }))).toBe('1.1.1.1');
    expect(clientKey(h({ 'x-real-ip': '3.3.3.3' }))).toBe('3.3.3.3');
    expect(clientKey(h({}))).toBe('unknown');
  });
});
