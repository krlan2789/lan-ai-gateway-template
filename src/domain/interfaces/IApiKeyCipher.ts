/**
 * Cipher contract for provider API keys at rest.
 *
 * Implemented by `ApiKeyEncryption` (AES-GCM) and by test stubs. Services
 * receive an instance through their constructor; nothing in the application
 * layer constructs a cipher directly.
 */
export interface IApiKeyCipher {
  /** Encrypt a plaintext API key. Returns base64 ciphertext and base64 IV. */
  encrypt(plaintext: string): Promise<{ ciphertext: string; iv: string }>;
  /** Decrypt a stored API key from its base64 ciphertext and IV. */
  decrypt(ciphertext: string, iv: string): Promise<string>;
}
