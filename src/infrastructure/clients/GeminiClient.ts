import { BaseAIClient } from "./BaseAIClient";
import type { ChatCompletionRequest, ChatCompletionResponse } from "../../domain/types/gateway.types";
import type { DiscoveredModel } from "../../domain/types/discovery.types";

interface GeminiContent {
  role: "user" | "model";
  parts: Array<{ text: string }>;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    totalTokenCount?: number;
  };
}

interface GeminiModel {
  name: string;
  displayName: string;
  description: string;
  inputTokenLimit: number;
  outputTokenLimit: number;
  supportedGenerationMethods: string[];
  temperature?: number;
  maxTemperature?: number;
  topP?: number;
  topK?: number;
}

/**
 * Google Gemini provider client.
 * Converts the canonical OpenAI chat format to the Gemini generateContent
 * API format and back.
 */
export class GeminiClient extends BaseAIClient {
  readonly providerType = "GEMINI" as const;

  constructor(apiKey: string, baseUrl = "https://generativelanguage.googleapis.com/v1beta", timeoutMs = 30_000) {
    super(apiKey, baseUrl, timeoutMs);
  }

  async chat(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const system = this.extractSystemPrompt(request.messages);
    const conversation = this.extractConversation(request.messages);

    const contents: GeminiContent[] = conversation.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    }));

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {},
    };
    if (request.temperature !== undefined) {
      (body.generationConfig as Record<string, unknown>).temperature = request.temperature;
    }
    if (request.maxTokens !== undefined) {
      (body.generationConfig as Record<string, unknown>).maxOutputTokens = request.maxTokens;
    }
    if (system) {
      body.systemInstruction = { parts: [{ text: system }] };
    }

    const raw = await this.post<GeminiResponse>(
      `${this.baseUrl}/models/${request.model}:generateContent?key=${this.apiKey}`,
      {},
      body
    );

    const content = raw.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? "")
      .join("") ?? "";

    return this.buildResponse(
      `gemini-${Date.now()}`,
      request.model,
      content,
      {
        promptTokens: raw.usageMetadata?.promptTokenCount ?? 0,
        completionTokens: raw.usageMetadata?.candidatesTokenCount ?? 0,
      },
      raw.candidates?.[0]?.finishReason ?? null
    );
  }

  async testConnection(): Promise<{ success: boolean; latencyMs: number; output: string; error?: string }> {
    const started = Date.now();
    try {
      const result = await this.chat({
        model: "gemini-3.1-flash-lite",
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
    const response = await this.get<{ models: GeminiModel[] }>(
      `${this.baseUrl}/models?key=${this.apiKey}`,
      {}
    );

    // Known deprecated/unavailable model patterns to filter out
    const deprecatedPatterns: string[] = [
      // "gemini-1.0-",
      // "gemini-1.5-flash-001",
      // "gemini-1.5-pro-001",
      // "gemini-2.0-flash", // Deprecated, replaced by newer versions
    ];

    const isDeprecated = (modelId: string) =>
      deprecatedPatterns.some((pattern) => modelId.includes(pattern));

    return response.models
      .filter((model) => model.supportedGenerationMethods?.includes("generateContent"))
      .filter((model) => !isDeprecated(model.name.replace(/^models\//, "")))
      .map((model) => ({
        modelId: model.name.replace(/^models\//, ""),
        maxTokens: model.outputTokenLimit || undefined,
        supportsTools: undefined,
        supportsVision: undefined,
      }));
  }
}