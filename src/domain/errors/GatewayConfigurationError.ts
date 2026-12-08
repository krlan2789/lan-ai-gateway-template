import { GatewayError } from "./GatewayError";

/**
 * Thrown when required AI Gateway configuration is missing or invalid.
 * Emitted by `createAiGateway()` (missing options) and by `loadEnvConfig()`
 * (missing environment variables). The message lists every unmet key so a
 * caller can fix them in one pass.
 */
export class GatewayConfigurationError extends GatewayError {
  constructor(public readonly missingKeys: readonly string[]) {
    super(
      `Missing or invalid AI Gateway configuration: ${missingKeys.join(", ")}`,
      500,
      "CONFIGURATION_ERROR",
    );
    this.name = "GatewayConfigurationError";
  }
}
