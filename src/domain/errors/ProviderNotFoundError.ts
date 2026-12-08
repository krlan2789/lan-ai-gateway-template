import { GatewayError } from "./GatewayError";

/**
 * Thrown when a provider is not found. Maps to HTTP 404 PROVIDER_NOT_FOUND.
 */
export class ProviderNotFoundError extends GatewayError {
  constructor(id: string) {
    super(`AI provider "${id}" not found`, 404, "PROVIDER_NOT_FOUND");
    this.name = "ProviderNotFoundError";
  }
}