import { BaseAIClient } from "./BaseAIClient";
import type { ChatCompletionRequest, ChatCompletionResponse } from "../../domain/types/gateway.types";
import type { ProviderType } from "../../domain/types/provider.types";
import type { DiscoveredModel } from "../../domain/types/discovery.types";

interface OpenAIModel {
  id: string;
  object: string;
  created: number;
  owned_by: string;
}

/**
 * OpenAI provider client.
 * Uses the native OpenAI chat completions API — no format conversion needed
 * since OpenAI chat format is the canonical gateway format.
 */
export class OpenAIClient extends BaseAIClient {
  readonly providerType: ProviderType = "OPENAI";

  constructor(apiKey: string, baseUrl = "https://api.openai.com/v1", timeoutMs = 30_000) {
    super(apiKey, baseUrl, timeoutMs);
  }

  async chat(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const body: Record<string, unknown> = {
      model: request.model,
      messages: request.messages,
      stream: false,
    };
    if (request.maxTokens !== undefined) body.max_tokens = request.maxTokens;
    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (request.tools !== undefined && request.tools.length > 0) body.tools = request.tools;

    const raw = await this.post<ChatCompletionResponse>(
      `${this.baseUrl}/chat/completions`,
      { Authorization: `Bearer ${this.apiKey}` },
      body
    );

    return {
      id: raw.id,
      object: raw.object ?? "chat.completion",
      created: raw.created ?? Math.floor(Date.now() / 1000),
      model: raw.model ?? request.model,
      choices: raw.choices ?? [],
      usage: raw.usage ?? { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    };
  }

  async testConnection(): Promise<{ success: boolean; latencyMs: number; output: string; error?: string }> {
    const started = Date.now();
    try {
      const result = await this.chat({
        model: "gpt-4o-mini",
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

  async discoverModels(): Promise<DiscoveredModel[]> {
    const response = await this.get<{ data: OpenAIModel[] }>(
      `${this.baseUrl}/models`,
      { Authorization: `Bearer ${this.apiKey}` }
    );

    return response.data.map((model) => ({
      modelId: model.id,
      maxTokens: undefined,
      supportsTools: undefined,
      supportsVision: undefined,
    }));
  }
}