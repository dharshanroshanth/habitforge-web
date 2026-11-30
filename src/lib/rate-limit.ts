import { NextResponse } from 'next/server';

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Bounded in-memory fixed-window limiter for brute-force auth protection.
 */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly windowMs: number,
    private readonly maxRequests: number,
    private readonly maxKeys = 10_000,
  ) {}

  check(key: string, nowMs = Date.now()): RateLimitResult {
    if (this.maxRequests <= 0) {
      return { allowed: true, retryAfterSeconds: 0, remaining: Number.MAX_SAFE_INTEGER };
    }

    const existing = this.buckets.get(key);
    if (!existing || existing.resetAt <= nowMs) {
      if (this.buckets.size >= this.maxKeys) {
        this.pruneExpired(nowMs);
        if (this.buckets.size >= this.maxKeys) {
          const oldestKey = this.buckets.keys().next().value;
          if (oldestKey !== undefined) this.buckets.delete(oldestKey);
        }
      }
      this.buckets.set(key, { count: 1, resetAt: nowMs + this.windowMs });
      return {
        allowed: true,
        retryAfterSeconds: Math.ceil(this.windowMs / 1000),
        remaining: Math.max(0, this.maxRequests - 1),
      };
    }

    if (existing.count >= this.maxRequests) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
        remaining: 0,
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
      remaining: Math.max(0, this.maxRequests - existing.count),
    };
  }

  private pruneExpired(nowMs: number): void {
    for (const [k, bucket] of this.buckets) {
      if (bucket.resetAt <= nowMs) {
        this.buckets.delete(k);
      }
    }
  }
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

const maxAuthAttempts = Number(process.env.RATE_LIMIT_AUTH_MAX ?? 10);
const authLimiter = new FixedWindowRateLimiter(
  60_000,
  Number.isFinite(maxAuthAttempts) ? maxAuthAttempts : 10,
);

export function enforceAuthRateLimit(req: Request, scope: 'login' | 'register'): NextResponse | null {
  const ip = getClientIp(req);
  const decision = authLimiter.check(`${scope}:${ip}`);
  if (decision.allowed) return null;

  return NextResponse.json(
    {
      error: 'rate_limited',
      message: 'Too many authentication attempts. Please retry shortly.',
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(decision.retryAfterSeconds),
        'X-RateLimit-Remaining': '0',
      },
    },
  );
}
