/**
 * CircuitBreaker domain entity unit tests — state machine transitions.
 */

import { describe, it, expect } from "bun:test";
import { CircuitBreaker } from "./CircuitBreaker";
import { DEFAULT_CIRCUIT_CONFIG } from "../types/circuit-breaker.types";

type BreakerOverrides = {
  id?: string;
  providerId?: string;
  state?: "HEALTHY" | "OPEN" | "HALF_OPEN";
  failureCount?: number;
  successCount?: number;
  lastFailureAt?: Date | null;
  lastSuccessAt?: Date | null;
  nextAttemptAt?: Date | null;
  config?: typeof DEFAULT_CIRCUIT_CONFIG;
};

function makeBreaker(overrides: BreakerOverrides = {}) {
  return new CircuitBreaker(
    overrides.id ?? "cb_1",
    overrides.providerId ?? "provider_1",
    overrides.state ?? "HEALTHY",
    overrides.failureCount ?? 0,
    overrides.successCount ?? 0,
    overrides.lastFailureAt ?? null,
    overrides.lastSuccessAt ?? null,
    overrides.nextAttemptAt ?? null,
    overrides.config ?? DEFAULT_CIRCUIT_CONFIG,
    new Date(),
    new Date()
  );
}

describe("CircuitBreaker entity", () => {
  it("should allow attempts when HEALTHY", () => {
    const breaker = makeBreaker();
    expect(breaker.canAttempt()).toBe(true);
  });

  it("should open after failureThreshold failures", () => {
    const breaker = makeBreaker({ failureCount: DEFAULT_CIRCUIT_CONFIG.failureThreshold - 1 });
    expect(breaker.onFailure()).toBe("OPEN");
  });

  it("should stay HEALTHY below the failure threshold", () => {
    const breaker = makeBreaker({ failureCount: 1 });
    expect(breaker.onFailure()).toBe("HEALTHY");
  });

  it("should transition OPEN to HALF_OPEN after timeout", () => {
    const past = new Date(Date.now() - 1000);
    const breaker = makeBreaker({
      state: "OPEN",
      nextAttemptAt: past,
    });
    expect(breaker.canAttempt()).toBe(true);
  });

  it("should block attempts while OPEN before timeout", () => {
    const future = new Date(Date.now() + 60_000);
    const breaker = makeBreaker({
      state: "OPEN",
      nextAttemptAt: future,
    });
    expect(breaker.canAttempt()).toBe(false);
  });

  it("should recover to HEALTHY after successThreshold successes in HALF_OPEN", () => {
    const breaker = makeBreaker({
      state: "HALF_OPEN",
      successCount: DEFAULT_CIRCUIT_CONFIG.successThreshold - 1,
    });
    expect(breaker.onSuccess()).toBe("HEALTHY");
  });

  it("should re-open on any failure in HALF_OPEN", () => {
    const breaker = makeBreaker({ state: "HALF_OPEN" });
    expect(breaker.onFailure()).toBe("OPEN");
  });
});