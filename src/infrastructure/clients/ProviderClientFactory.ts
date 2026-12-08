import { OpenAIClient } from "./OpenAIClient";
import { AnthropicClient } from "./AnthropicClient";
import { GeminiClient } from "./GeminiClient";
import { OllamaClient } from "./OllamaClient";
import { CustomOpenAIClient } from "./CustomOpenAIClient";
import { OpenCodeV2Client } from "./OpenCodeV2Client";
import type { Provider } from "../../domain/entities/Provider";
import type { IProviderClient } from "../../domain/interfaces/IProviderClient";
import { ValidationError } from "../../domain/errors/ValidationError";

/**
 * Factory that builds the appropriate provider client for a Provider entity.
 * The decrypted API key is passed in separately so the entity never holds it.
 */
export class ProviderClientFactory {
  static create(provider: Provider, apiKey: string): IProviderClient {
    const timeoutMs = (provider.config?.timeoutMs as number | undefined) ?? 30_000;

    switch (provider.type) {
      case "OPENAI":
        return new OpenAIClient(apiKey, provider.effectiveBaseUrl, timeoutMs);
      case "ANTHROPIC":
        return new AnthropicClient(apiKey, provider.effectiveBaseUrl, timeoutMs);
      case "GEMINI":
        return new GeminiClient(apiKey, provider.effectiveBaseUrl, timeoutMs);
      case "OLLAMA":
        return new OllamaClient(apiKey, provider.effectiveBaseUrl, timeoutMs);
      case "CUSTOM_OPENAI":
        if (!provider.baseUrl) {
          throw new ValidationError("CUSTOM_OPENAI providers require a baseUrl");
        }
        return new CustomOpenAIClient(apiKey, provider.effectiveBaseUrl, timeoutMs);
      case "OPENCODE_V2":
        return new OpenCodeV2Client(apiKey, provider.effectiveBaseUrl, timeoutMs);
      default:
        throw new ValidationError(`Unsupported provider type: ${provider.type}`);
    }
  }
}