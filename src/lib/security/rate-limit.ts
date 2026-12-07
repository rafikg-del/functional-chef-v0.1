/**
 * In-memory sliding-window rate limiter.
 *
 * shortcut: state lives in module memory, so the limit is PER SERVER INSTANCE
 * (each serverless lambda / cold start has its own counters). Best-effort for a
 * closed pilot; move to a shared store (Redis/Upstash/Supabase) before open launch.
 */

import { NextResponse } from 'next/server';

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSeconds: number };

export interface RateLimiter {
  check(key: string): RateLimitResult;
}

export function createRateLimiter(opts: {
  limit: number;
  windowMs: number;
  /** Injectable clock (ms) for tests. */
  now?: () => number;
}): RateLimiter {
  const { limit, windowMs, now = Date.now } = opts;
  const hits = new Map<string, number[]>();

  return {
    check(key) {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((ts) => t - ts < windowMs);

      if (recent.length >= limit) {
        hits.set(key, recent);
        return { ok: false, retryAfterSeconds: Math.ceil((recent[0] + windowMs - t) / 1000) };
      }
      recent.push(t);
      hits.set(key, recent);

      // Opportunistic sweep so one-shot IPs don't accumulate forever.
      if (hits.size > 1000) {
        hits.forEach((ts, k) => {
          if (ts.every((x) => t - x >= windowMs)) hits.delete(k);
        });
      }
      return { ok: true };
    },
  };
}

/**
 * Client IP from proxy headers. Trustworthy only behind a proxy that sets/overwrites
 * x-forwarded-for (Vercel does). Unidentifiable clients share one 'unknown' bucket.
 */
export function clientKey(headers: Pick<Headers, 'get'>): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || 'unknown';
}

/** Returns a 429 response (with Retry-After) when over the limit, else null. */
export function rateLimitResponse(
  limiter: RateLimiter,
  headers: Pick<Headers, 'get'>
): NextResponse | null {
  const r = limiter.check(clientKey(headers));
  if (r.ok) return null;
  return NextResponse.json(
    { error: 'Trop de requêtes. Réessayez plus tard.' },
    { status: 429, headers: { 'Retry-After': String(r.retryAfterSeconds) } }
  );
}
