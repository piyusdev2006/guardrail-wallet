/**
 * Rate limiting using Upstash Redis.
 * Protects API endpoints from abuse and brute-force attacks.
 */

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

let redis: Redis | null = null;
let ratelimitInstance: Ratelimit | null = null;

function getRatelimit(): Ratelimit | null {
  if (!ratelimitInstance && process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN) {
    redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    });
    ratelimitInstance = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(100, "60 s"),
      prefix: "@guardrail/ratelimit",
    });
  }
  return ratelimitInstance;
}

export async function checkRateLimit(identifier: string) {
  const rl = getRatelimit();
  if (!rl) {
    // No Redis configured - allow all requests (fail open)
    return { success: true, limit: -1, remaining: -1, reset: -1 };
  }
  const { success, limit, remaining, reset } = await rl.limit(identifier);
  return {
    success,
    limit,
    remaining,
    reset,
  };
}

/**
 * Different rate limits for different endpoint types
 */
export const RATE_LIMITS = {
  checkout: { window: "60 s", max: 30 }, // 30 checkouts per minute
  api: { window: "60 s", max: 100 }, // 100 API calls per minute
  auth: { window: "60 s", max: 10 }, // 10 auth attempts per minute
} as const;
