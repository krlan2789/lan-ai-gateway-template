import { GatewayError } from "./GatewayError";

/**
 * Thrown when a requested model is not found or not mapped to a tier.
 * Maps to HTTP 404 MODEL_NOT_FOUND.
 */
export class ModelNotFoundError extends GatewayError {
  constructor(modelId: string) {
    super(`Model "${modelId}" not found or not mapped to a tier`, 404, "MODEL_NOT_FOUND");
    this.name = "ModelNotFoundError";
  }
}