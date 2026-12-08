import { OpenAIClient } from "./OpenAIClient";

/**
 * Custom OpenAI-compatible provider client.
 * For any provider exposing an OpenAI-compatible /chat/completions endpoint
 * (e.g. vLLM, LM Studio, Together, Groq). Requires a base URL.
 */
export class CustomOpenAIClient extends OpenAIClient {
  override readonly providerType = "CUSTOM_OPENAI" as const;

  constructor(apiKey: string, baseUrl: string, timeoutMs = 30_000) {
    super(apiKey, baseUrl, timeoutMs);
  }
}