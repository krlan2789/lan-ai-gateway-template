import type { CircuitBreakerState } from "../types/circuit-breaker.types";

/**
 * Circuit breaker contract.
 * Implemented by CircuitBreakerService in the application layer.
 */
export interface ICircuitBreaker {
  /** Get the current state for a provider (creating a default row if absent). */
  getState(providerId: string): Promise<CircuitBreakerState>;
  /** Whether a request may be attempted against this provider right now. */
  canAttempt(providerId: string): Promise<boolean>;
  /** Record a successful request. */
  recordSuccess(providerId: string): Promise<void>;
  /** Record a failed request. */
  recordFailure(providerId: string): Promise<void>;
}