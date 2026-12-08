import { GatewayError } from "./GatewayError";

/**
 * Thrown when AES-GCM encryption/decryption of a provider API key fails.
 * Maps to HTTP 500 ENCRYPTION_ERROR.
 */
export class EncryptionError extends GatewayError {
  constructor(message = "Failed to encrypt/decrypt provider API key") {
    super(message, 500, "ENCRYPTION_ERROR");
    this.name = "EncryptionError";
  }
}