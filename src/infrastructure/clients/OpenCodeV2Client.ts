import { OpenAIClient } from "./OpenAIClient";
import { OPENCODE_V2_DEFAULT_BASE_URL } from "../../domain/types/provider.types";

/**
 * Default model used by Test Connection for the OpenCode V2 provider.
 * Exported so `ProxyService` reports the exact same model the client calls.
 */
export const OPENCODE_V2_DEFAULT_TEST_MODEL = "deepseek-v4.1-flash";

/**
 * OpenCode V2 provider client.
 * Speaks the OpenAI-compatible protocol at https://opencode.ai/inference/v1
 * (`POST /chat/completions`, `GET /models`). Subclasses `OpenAIClient` only to
 * swap the provider type and the test-connection model — `gpt-4o-mini` does not
 * exist on the OpenCode inference catalog.
 */
export class OpenCodeV2Client extends OpenAIClient {
  override readonly providerType = "OPENCODE_V2" as const;

  constructor(apiKey: string, baseUrl = OPENCODE_V2_DEFAULT_BASE_URL, timeoutMs = 30_000) {
    super(apiKey, baseUrl, timeoutMs);
  }

  override async testConnection(): Promise<{ success: boolean; latencyMs: number; output: string; error?: string }> {
    const started = Date.now();
    try {
      const result = await this.chat({
        model: OPENCODE_V2_DEFAULT_TEST_MODEL,
        messages: [{ role: "user", content: "Say hello in one short sentence." }],
        maxTokens: 16,
      });
      return {
        success: true,
        latencyMs: Date.now() - started,
        output: result.choices[0]?.message.content ?? "",
      };
    } catch (error) {
      return {
        success: false,
        latencyMs: Date.now() - started,
        output: "",
        error: (error as Error).message,
      };
    }
  }
}
