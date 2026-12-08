import { GatewayError } from "./GatewayError";

/**
 * Thrown when a provider's circuit breaker is OPEN and the request
 * cannot be routed to it. Maps to HTTP 503 CIRCUIT_OPEN.
 */
export class CircuitOpenError extends GatewayError {
  constructor(providerName: string) {
    super(
      `Circuit breaker is open for provider "${providerName}"`,
      503,
      "CIRCUIT_OPEN"
    );
    this.name = "CircuitOpenError";
  }
}