import type { GatewayPrismaClient } from "../../lib/prisma";
import type { ICircuitBreaker } from "../../domain/interfaces/ICircuitBreaker";
import type { CircuitBreakerState, CircuitConfig, CircuitState } from "../../types/ai-gateway";
import { DEFAULT_CIRCUIT_CONFIG } from "../../types/ai-gateway";

/**
 * CircuitBreakerService — per-provider resilience state machine.
 *
 * State transitions:
 *   HEALTHY   → OPEN        (failureThreshold consecutive failures)
 *   OPEN      → HALF_OPEN   (timeoutMs elapsed, one test request allowed)
 *   HALF_OPEN → HEALTHY     (successThreshold consecutive successes)
 *   HALF_OPEN → OPEN        (any failure during half-open probing)
 *
 * State is persisted in the circuit_breakers table and cached in memory
 * to avoid a database round-trip on every request.
 */
export class CircuitBreakerService implements ICircuitBreaker {
  private cache = new Map<string, CircuitBreakerState>();

  constructor(private readonly prisma: GatewayPrismaClient) {}

  async getState(providerId: string): Promise<CircuitBreakerState> {
    const cached = this.cache.get(providerId);
    if (cached) return cached;

    let row = await this.prisma.circuitBreaker.findUnique({ where: { provider_id: providerId } });
    if (!row) {
      row = await this.prisma.circuitBreaker.create({
        data: { provider_id: providerId },
      });
    }

    const state = this.toState(row);
    this.cache.set(providerId, state);
    return state;
  }

  async canAttempt(providerId: string): Promise<boolean> {
    const state = await this.getState(providerId);
    if (state.state !== "OPEN") return true;

    const now = new Date();
    if (state.nextAttemptAt && now >= state.nextAttemptAt) {
      // Timeout elapsed — transition to HALF_OPEN and allow a test request.
      await this.transition(providerId, "HALF_OPEN", {
        nextAttemptAt: null,
      });
      return true;
    }
    return false;
  }

  async recordSuccess(providerId: string): Promise<void> {
    const state = await this.getState(providerId);
    const now = new Date();
    const nextState = state.state === "HALF_OPEN"
      ? (state.successCount + 1 >= state.config.successThreshold ? "HEALTHY" : "HALF_OPEN")
      : "HEALTHY";

    await this.transition(providerId, nextState, {
      successCount: state.successCount + 1,
      failureCount: nextState === "HEALTHY" ? 0 : state.failureCount,
      lastSuccessAt: now,
      nextAttemptAt: null,
    });
  }

  async recordFailure(providerId: string): Promise<void> {
    const state = await this.getState(providerId);
    const now = new Date();
    const nextState = state.state === "HALF_OPEN"
      ? "OPEN"
      : (state.failureCount + 1 >= state.config.failureThreshold ? "OPEN" : "HEALTHY");

    await this.transition(providerId, nextState, {
      failureCount: state.failureCount + 1,
      successCount: nextState === "OPEN" ? 0 : state.successCount,
      lastFailureAt: now,
      nextAttemptAt: nextState === "OPEN"
        ? new Date(now.getTime() + state.config.timeoutMs)
        : null,
    });
  }

  /**
   * Persist a state transition and refresh the in-memory cache.
   */
  private async transition(
    providerId: string,
    state: CircuitState,
    patch: Partial<{
      failureCount: number;
      successCount: number;
      lastFailureAt: Date | null;
      lastSuccessAt: Date | null;
      nextAttemptAt: Date | null;
    }>
  ): Promise<void> {
    const row = await this.prisma.circuitBreaker.update({
      where: { provider_id: providerId },
      data: {
        state,
        ...(patch.failureCount !== undefined && { failure_count: patch.failureCount }),
        ...(patch.successCount !== undefined && { success_count: patch.successCount }),
        ...(patch.lastFailureAt !== undefined && { last_failure_at: patch.lastFailureAt }),
        ...(patch.lastSuccessAt !== undefined && { last_success_at: patch.lastSuccessAt }),
        ...(patch.nextAttemptAt !== undefined && { next_attempt_at: patch.nextAttemptAt }),
      },
    });
    this.cache.set(providerId, this.toState(row));
  }

  private toState(row: {
    state: string;
    failure_count: number;
    success_count: number;
    last_failure_at: Date | null;
    last_success_at: Date | null;
    next_attempt_at: Date | null;
    config: unknown;
  }): CircuitBreakerState {
    const rawConfig = (row.config ?? {}) as Partial<CircuitConfig>;
    return {
      state: row.state as CircuitState,
      failureCount: row.failure_count,
      successCount: row.success_count,
      lastFailureAt: row.last_failure_at,
      lastSuccessAt: row.last_success_at,
      nextAttemptAt: row.next_attempt_at,
      config: {
        failureThreshold: rawConfig.failureThreshold ?? DEFAULT_CIRCUIT_CONFIG.failureThreshold,
        successThreshold: rawConfig.successThreshold ?? DEFAULT_CIRCUIT_CONFIG.successThreshold,
        timeoutMs: rawConfig.timeoutMs ?? DEFAULT_CIRCUIT_CONFIG.timeoutMs,
      },
    };
  }
}