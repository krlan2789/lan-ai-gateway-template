import { Elysia } from "elysia";
import type { AnyElysia } from "elysia";

/**
 * Rate limiter — in-memory, per Elysia instance.
 *
 * Tracks request counts per key (IP or user ID) within time windows and
 * periodically cleans up expired entries. All state (store + cleanup timer)
 * lives inside the `createRateLimiter` closure: no module-level Map, no
 * module-level interval, so tests and multiple plugin instances never share
 * state.
 */

/** A rate-limit window: how many requests are allowed per `windowMs`. */
export interface RateLimitWindow {
  windowMs: number;
  max: number;
}

/** Optional per-route overrides for `createRateLimiter`. */
export interface RateLimitOptions {
  chat?: RateLimitWindow;
  gateway?: RateLimitWindow;
  admin?: RateLimitWindow;
  default?: RateLimitWindow;
}

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

/**
 * Extract a rate-limit key from the request.
 * If the request has a valid JWT Bearer token, use the user ID.
 * Otherwise fall back to IP address.
 */
function getKey(request: Request): string {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7);
    try {
      const segment = token.split(".")[1];
      const payload = segment
        ? JSON.parse(Buffer.from(segment, "base64url").toString())
        : undefined;
      if (payload?.id) return `user:${payload.id}`;
    } catch {
      // Token decode failed — treat as anonymous
    }
  }
  // IP-based fallback
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return `ip:${forwarded.split(",")[0]?.trim() ?? ""}`;
  const realIp = request.headers.get("x-real-ip");
  if (realIp) return `ip:${realIp}`;
  return "ip:unknown";
}

/**
 * Apply the appropriate rate-limit rule based on request path.
 *
 * Defaults (from API spec, unchanged):
 *   - /health, /ping  → exempt
 *   - /gateway/chat   → 60 requests / 1 min
 *   - /gateway/*      → 200 requests / 1 min
 *   - /admin/*        → 200 requests / 1 min
 *   - everything else → 100 requests / 15 min
 */
function getLimitForPath(path: string, options: RateLimitOptions): RateLimitWindow {
  if (path.startsWith("/gateway/chat")) {
    return options.chat ?? { windowMs: 60 * 1000, max: 60 };
  }
  if (path.startsWith("/gateway/")) {
    return options.gateway ?? { windowMs: 60 * 1000, max: 200 };
  }
  if (path.startsWith("/admin/")) {
    return options.admin ?? { windowMs: 60 * 1000, max: 200 };
  }
  return options.default ?? { windowMs: 15 * 60 * 1000, max: 100 };
}

/**
 * Build the rate-limiting Elysia plugin.
 *
 * Must be registered BEFORE feature routes so its `onBeforeHandle` hook runs
 * on every request. The cleanup timer is `unref`'d so it never keeps a
 * process (or test runner) alive.
 */
export function createRateLimiter(options: RateLimitOptions = {}): AnyElysia {
  const store = new Map<string, RateLimitEntry>();

  // Cleanup expired entries every 60 seconds
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store) {
      if (entry.resetAt <= now) store.delete(key);
    }
  }, 60_000);
  timer.unref?.();

  function check(key: string, windowMs: number, max: number): {
    allowed: boolean;
    remaining: number;
    resetAt: number;
  } {
    const now = Date.now();
    const entry = store.get(key);

    if (!entry || now >= entry.resetAt) {
      // New window
      store.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: max - 1, resetAt: now + windowMs };
    }

    entry.count++;
    return {
      allowed: entry.count <= max,
      remaining: Math.max(0, max - entry.count),
      resetAt: entry.resetAt,
    };
  }

  return new Elysia({ name: "ai-gateway-rate-limiter" }).onBeforeHandle(
    ({ request, set, path }) => {
      // Exempt health-check endpoints
      if (path === "/health" || path === "/ping") return;

      const key = getKey(request);
      const { windowMs, max } = getLimitForPath(path, options);

      const { allowed, remaining, resetAt } = check(key, windowMs, max);

      // Set rate-limit headers on every response
      set.headers["X-RateLimit-Limit"] = String(max);
      set.headers["X-RateLimit-Remaining"] = String(remaining);
      set.headers["X-RateLimit-Reset"] = String(Math.ceil(resetAt / 1000));

      if (!allowed) {
        set.status = 429;
        return {
          success: false,
          message: "Rate limit exceeded. Please try again later.",
          data: null,
        };
      }
    },
  ).as("global");
}
