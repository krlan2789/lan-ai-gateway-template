import { BaseAIClient } from "./BaseAIClient";
import type { ChatCompletionRequest, ChatCompletionResponse } from "../../domain/types/gateway.types";
import type { DiscoveredModel } from "../../domain/types/discovery.types";

interface AnthropicMessage {
  role: "user" | "assistant";
  content: string;
}

interface AnthropicResponse {
  id: string;
  content: Array<{ type: string; text?: string }>;
  usage?: { input_tokens?: number; output_tokens?: number };
}

interface AnthropicModel {
  id: string;
  display_name: string;
  type: string;
  created_at: string;
}

/**
 * Anthropic provider client.
 * Converts the canonical OpenAI chat format to the Anthropic Messages API
 * format and back.
 */
export class AnthropicClient extends BaseAIClient {
  readonly providerType = "ANTHROPIC" as const;

  constructor(apiKey: string, baseUrl = "https://api.anthropic.com", timeoutMs = 30_000) {
    super(apiKey, baseUrl, timeoutMs);
  }

  async chat(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const system = this.extractSystemPrompt(request.messages);
    const conversation = this.extractConversation(request.messages);

    const body: Record<string, unknown> = {
      model: request.model,
      max_tokens: request.maxTokens ?? 1024,
      messages: conversation.map((m): AnthropicMessage => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.content,
      })),
    };
    if (system) body.system = system;
    if (request.temperature !== undefined) body.temperature = request.temperature;

    const raw = await this.post<AnthropicResponse>(
      `${this.baseUrl}/v1/messages`,
      {
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body
    );

    const content = raw.content
      .filter((c) => c.type === "text" && c.text)
      .map((c) => c.text as string)
      .join("");

    return this.buildResponse(
      raw.id,
      request.model,
      content,
      {
        promptTokens: raw.usage?.input_tokens ?? 0,
        completionTokens: raw.usage?.output_tokens ?? 0,
      }
    );
  }

  async testConnection(): Promise<{ success: boolean; latencyMs: number; output: string; error?: string }> {
    const started = Date.now();
    try {
      const result = await this.chat({
        model: "claude-3-5-haiku-20241022",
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
    const response = await this.post<{ data: AnthropicModel[] }>(
      `${this.baseUrl}/v1/models`,
      {
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      {}
    );

    return response.data.map((model) => ({
      modelId: model.id,
      maxTokens: undefined,
      supportsTools: undefined,
      supportsVision: undefined,
    }));
  }
}