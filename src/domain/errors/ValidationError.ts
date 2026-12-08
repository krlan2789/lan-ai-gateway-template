import { GatewayError } from "./GatewayError";

/**
 * Thrown when a request fails validation at the application layer.
 * Maps to HTTP 400 VALIDATION_ERROR.
 */
export class ValidationError extends GatewayError {
  constructor(message = "Invalid request parameters") {
    super(message, 400, "VALIDATION_ERROR");
    this.name = "ValidationError";
  }
}