/**
 * AES-GCM encryption/decryption for provider API keys at rest.
 *
 * Uses the Web Crypto API (available natively in Bun) with a 32-byte
 * base64-encoded key supplied to the constructor. Each encryption generates
 * a fresh random 12-byte IV which is stored alongside the ciphertext so it
 * can be decrypted later.
 *
 * The key material is validated lazily on first use — constructing an
 * instance with an invalid key never throws, so a plugin can be created
 * before secret material is finalised.
 */

import type { IApiKeyCipher } from "../../domain/interfaces/IApiKeyCipher";
import { EncryptionError } from "../../domain/errors/EncryptionError";

const IV_LENGTH = 12;

export class ApiKeyEncryption implements IApiKeyCipher {
  private keyPromise: Promise<CryptoKey> | null = null;

  constructor(private readonly encryptionKey: string) {}

  /**
   * Import the AES-GCM key, validating that it decodes to exactly 32 bytes.
   * Runs on first use; the rejection is cached for the instance lifetime.
   */
  private importKey(): Promise<CryptoKey> {
    if (!this.keyPromise) {
      this.keyPromise = (async () => {
        const raw = Buffer.from(this.encryptionKey, "base64");
        if (raw.length !== 32) {
          throw new EncryptionError(
            "AI_GATEWAY_ENCRYPTION_KEY must decode to exactly 32 bytes (base64-encoded)",
          );
        }
        return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, [
          "encrypt",
          "decrypt",
        ]);
      })();
    }
    return this.keyPromise;
  }

  /**
   * Encrypt a plaintext API key.
   * Returns the base64 ciphertext and base64 IV for storage.
   */
  async encrypt(plaintext: string): Promise<{ ciphertext: string; iv: string }> {
    try {
      const key = await this.importKey();
      const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
      const encoded = new TextEncoder().encode(plaintext);
      const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        encoded,
      );
      return {
        ciphertext: Buffer.from(ciphertext).toString("base64"),
        iv: Buffer.from(iv).toString("base64"),
      };
    } catch (error) {
      throw new EncryptionError(`Failed to encrypt API key: ${(error as Error).message}`);
    }
  }

  /**
   * Decrypt a stored API key from its base64 ciphertext and IV.
   */
  async decrypt(ciphertext: string, iv: string): Promise<string> {
    try {
      const key = await this.importKey();
      const decrypted = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: Buffer.from(iv, "base64") },
        key,
        Buffer.from(ciphertext, "base64"),
      );
      return new TextDecoder().decode(decrypted);
    } catch (error) {
      throw new EncryptionError(`Failed to decrypt API key: ${(error as Error).message}`);
    }
  }
}
