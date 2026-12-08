import { GatewayError } from "./GatewayError";

/**
 * Thrown when no healthy provider is available for the requested tier.
 * Maps to HTTP 503 PROVIDER_UNAVAILABLE.
 */
export class ProviderUnavailableError extends GatewayError {
  constructor(message = "No healthy providers available for the requested tier") {
    super(message, 503, "PROVIDER_UNAVAILABLE");
    this.name = "ProviderUnavailableError";
  }
}