/**
 * ApiKeyEncryption unit tests — AES-GCM encrypt/decrypt roundtrip.
 *
 * Re-based on the instance API: the cipher receives an explicit 32-byte
 * base64 key through its constructor (the source suite used static methods
 * reading the env singleton, which no longer exists).
 */

import { describe, it, expect } from "bun:test";
import { ApiKeyEncryption } from "./ApiKeyEncryption";
import { EncryptionError } from "../../domain/errors/EncryptionError";

/** Deterministic 32-byte base64 key (Buffer.alloc(32, 7)). */
const KEY = Buffer.alloc(32, 7).toString("base64");

describe("ApiKeyEncryption", () => {
  it("should encrypt and decrypt an API key roundtrip", async () => {
    const cipher = new ApiKeyEncryption(KEY);
    const plaintext = "sk-test-1234567890";

    const { ciphertext, iv } = await cipher.encrypt(plaintext);

    expect(ciphertext).toBeTruthy();
    expect(iv).toBeTruthy();
    expect(ciphertext).not.toContain(plaintext);

    const decrypted = await cipher.decrypt(ciphertext, iv);
    expect(decrypted).toBe(plaintext);
  });

  it("should produce a different ciphertext for the same plaintext (random IV)", async () => {
    const cipher = new ApiKeyEncryption(KEY);
    const plaintext = "sk-test-1234567890";

    const first = await cipher.encrypt(plaintext);
    const second = await cipher.encrypt(plaintext);

    expect(first.ciphertext).not.toBe(second.ciphertext);
    expect(first.iv).not.toBe(second.iv);
  });

  it("should reject decryption with a wrong IV", async () => {
    const cipher = new ApiKeyEncryption(KEY);
    const { ciphertext } = await cipher.encrypt("sk-test-1234567890");
    const wrongIv = Buffer.from(new Uint8Array(12)).toString("base64");

    await expect(cipher.decrypt(ciphertext, wrongIv)).rejects.toThrow(EncryptionError);
  });

  it("should reject decryption with a tampered ciphertext", async () => {
    const cipher = new ApiKeyEncryption(KEY);
    const { ciphertext, iv } = await cipher.encrypt("sk-test-1234567890");

    const bytes = Buffer.from(ciphertext, "base64");
    bytes[0] = bytes[0]! ^ 0xff;
    const tampered = bytes.toString("base64");

    await expect(cipher.decrypt(tampered, iv)).rejects.toThrow(EncryptionError);
  });

  it("should reject a 31-byte key on first use with EncryptionError mentioning 32 bytes", async () => {
    const shortKey = Buffer.alloc(31, 7).toString("base64");
    const cipher = new ApiKeyEncryption(shortKey);

    await expect(cipher.encrypt("sk-test")).rejects.toThrow(EncryptionError);
    await expect(cipher.encrypt("sk-test")).rejects.toThrow(/32 bytes/);
  });

  it("should not throw when constructed with an invalid key (lazy validation)", () => {
    const shortKey = Buffer.alloc(31, 7).toString("base64");
    expect(() => new ApiKeyEncryption(shortKey)).not.toThrow();
  });
});
