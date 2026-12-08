import { OpenAIClient } from "./OpenAIClient";
import type { DiscoveredModel } from "../../domain/types/discovery.types";

interface OllamaModel {
  name: string;
  model: string;
  modified_at: string;
  size: number;
  digest: string;
  details?: {
    parent_model: string;
    format: string;
    family: string;
    families: string[];
    parameter_size: string;
    quantization_level: string;
  };
}

/**
 * Ollama provider client.
 * Ollama exposes an OpenAI-compatible API at /v1, so it reuses the
 * OpenAI client implementation with the local Ollama base URL.
 */
export class OllamaClient extends OpenAIClient {
  override readonly providerType = "OLLAMA" as const;

  constructor(apiKey = "ollama", baseUrl = "http://localhost:11434/v1", timeoutMs = 30_000) {
    super(apiKey, baseUrl, timeoutMs);
  }

  override async testConnection(): Promise<{ success: boolean; latencyMs: number; output: string; error?: string }> {
    const started = Date.now();
    try {
      const result = await this.chat({
        model: "llama3.2",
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

  override async discoverModels(): Promise<DiscoveredModel[]> {
    // Ollama uses /api/tags endpoint, not /v1/models
    const baseUrl = this.baseUrl.replace(/\/v1$/, "");
    const response = await this.post<{ models: OllamaModel[] }>(
      `${baseUrl}/api/tags`,
      {},
      {}
    );

    return response.models.map((model) => ({
      modelId: model.name,
      maxTokens: undefined,
      supportsTools: undefined,
      supportsVision: undefined,
    }));
  }
}