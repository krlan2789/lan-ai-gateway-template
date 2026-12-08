import type { ProviderType } from "../types/provider.types";
import { OPENCODE_V2_DEFAULT_BASE_URL } from "../types/provider.types";

/**
 * AI Provider domain entity.
 * Plain, immutable domain object — no framework dependencies.
 */
export class Provider {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly displayName: string,
    public readonly type: ProviderType,
    public readonly baseUrl: string | null,
    public readonly isActive: boolean,
    public readonly priority: number,
    public readonly config: Record<string, unknown>,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly apiKeyEncrypted: string,
    public readonly apiKeyIv: string
  ) {}

  /**
   * Whether this provider type requires a base URL override.
   */
  get requiresBaseUrl(): boolean {
    return this.type === "CUSTOM_OPENAI";
  }

  /**
   * Effective base URL for API calls. Falls back to the provider's
   * well-known default when none is configured.
   */
  get effectiveBaseUrl(): string {
    if (this.baseUrl) return this.baseUrl.replace(/\/$/, "");
    switch (this.type) {
      case "OPENAI":
        return "https://api.openai.com/v1";
      case "ANTHROPIC":
        return "https://api.anthropic.com";
      case "GEMINI":
        return "https://generativelanguage.googleapis.com/v1beta";
      case "OLLAMA":
        return "http://localhost:11434/v1";
      case "OPENCODE_V2":
        return OPENCODE_V2_DEFAULT_BASE_URL;
      default:
        return "";
    }
  }
}