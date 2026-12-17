export interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const buckets = new Map<string, number[]>();

function pruneStaleBuckets(now: number, maxWindowMs: number): void {
  if (buckets.size < 500) return;
  for (const [key, timestamps] of buckets.entries()) {
    const active = timestamps.filter((t) => now - t < maxWindowMs);
    if (active.length === 0) {
      buckets.delete(key);
    } else {
      buckets.set(key, active);
    }
  }
}

export function checkRateLimit(
  key: string,
  config: RateLimitConfig,
  now = Date.now()
): RateLimitResult {
  pruneStaleBuckets(now, config.windowMs);

  const existing = buckets.get(key) ?? [];
  const active = existing.filter((ts) => now - ts < config.windowMs);

  if (active.length >= config.maxRequests) {
    const oldest = active[0];
    const retryAfterMs = Math.max(0, config.windowMs - (now - oldest));
    buckets.set(key, active);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    };
  }

  active.push(now);
  buckets.set(key, active);
  return {
    allowed: true,
    remaining: Math.max(0, config.maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitBuckets(): void {
  buckets.clear();
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}
