import { t } from "elysia";
import type { Static } from "elysia";

/**
 * Circuit breaker state machine:
 *   HEALTHY   → normal operation, failures accumulate
 *   OPEN      → provider is skipped, waits for timeout
 *   HALF_OPEN → one test request allowed; success → HEALTHY, failure → OPEN
 */
export const CircuitState = t.Union([
  t.Literal("HEALTHY"),
  t.Literal("OPEN"),
  t.Literal("HALF_OPEN"),
]);

export type CircuitState = Static<typeof CircuitState>;

export const CIRCUIT_STATES: CircuitState[] = ["HEALTHY", "OPEN", "HALF_OPEN"];

/**
 * Circuit breaker configuration. Stored in the `config` JSON column of
 * circuit_breakers, with sensible defaults applied when absent.
 */
export interface CircuitConfig {
  /** Consecutive failures before the breaker opens. */
  failureThreshold: number;
  /** Consecutive successes in HALF_OPEN before recovering to HEALTHY. */
  successThreshold: number;
  /** Milliseconds the breaker stays OPEN before allowing a test request. */
  timeoutMs: number;
}

export const DEFAULT_CIRCUIT_CONFIG: CircuitConfig = {
  failureThreshold: 5,
  successThreshold: 2,
  timeoutMs: 60_000,
};

/**
 * Circuit breaker state as exposed by GET /gateway/health.
 */
export interface CircuitBreakerState {
  state: CircuitState;
  failureCount: number;
  successCount: number;
  lastFailureAt: Date | null;
  lastSuccessAt: Date | null;
  nextAttemptAt: Date | null;
  config: CircuitConfig;
}