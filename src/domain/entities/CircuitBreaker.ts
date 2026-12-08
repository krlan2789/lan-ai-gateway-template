import type { CircuitConfig, CircuitState } from "../types/circuit-breaker.types";

/**
 * Circuit Breaker domain entity.
 * Encapsulates the state machine transitions:
 *   HEALTHY → OPEN (failureThreshold reached)
 *   OPEN    → HALF_OPEN (timeout elapsed)
 *   HALF_OPEN → HEALTHY (successThreshold reached) | OPEN (any failure)
 */
export class CircuitBreaker {
  constructor(
    public readonly id: string,
    public readonly providerId: string,
    public readonly state: CircuitState,
    public readonly failureCount: number,
    public readonly successCount: number,
    public readonly lastFailureAt: Date | null,
    public readonly lastSuccessAt: Date | null,
    public readonly nextAttemptAt: Date | null,
    public readonly config: CircuitConfig,
    public readonly createdAt: Date,
    public readonly updatedAt: Date
  ) {}

  /**
   * Whether a request may currently be attempted against this provider.
   */
  canAttempt(now: Date = new Date()): boolean {
    if (this.state === "OPEN") {
      return this.nextAttemptAt !== null && now >= this.nextAttemptAt;
    }
    return true;
  }

  /**
   * Compute the next state after a successful request.
   */
  onSuccess(now: Date = new Date()): CircuitState {
    if (this.state === "HALF_OPEN") {
      return this.successCount + 1 >= this.config.successThreshold ? "HEALTHY" : "HALF_OPEN";
    }
    return "HEALTHY";
  }

  /**
   * Compute the next state after a failed request.
   */
  onFailure(now: Date = new Date()): CircuitState {
    if (this.state === "HALF_OPEN") return "OPEN";
    if (this.failureCount + 1 >= this.config.failureThreshold) return "OPEN";
    return "HEALTHY";
  }
}