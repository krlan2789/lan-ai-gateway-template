import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  ChatMessage,
} from "../../domain/types/gateway.types";
import type { IProviderClient } from "../../domain/interfaces/IProviderClient";
import type { ProviderType } from "../../domain/types/provider.types";
import type { DiscoveredModel } from "../../domain/types/discovery.types";

/**
 * Base class for all AI provider clients.
 *
 * Every provider client extends this class and implements the standardized
 * `chat`, `testConnection`, and `discoverModels` methods. Requests are normalized to the OpenAI
 * chat format as the canonical shape; each client is responsible for
 * converting to/from its provider's native wire format.
 */
export abstract class BaseAIClient implements IProviderClient {
  abstract readonly providerType: ProviderType;

  protected constructor(
    protected readonly apiKey: string,
    protected readonly baseUrl: string,
    protected readonly timeoutMs: number = 30_000
  ) {}

  abstract chat(request: ChatCompletionRequest): Promise<ChatCompletionResponse>;

  abstract testConnection(): Promise<{
    success: boolean;
    latencyMs: number;
    output: string;
    error?: string;
  }>;

  abstract discoverModels(): Promise<DiscoveredModel[]>;

  /**
   * Perform a JSON POST request with a timeout and normalized error handling.
   */
  protected async post<T>(url: string, headers: Record<string, string>, body: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(`Upstream provider error (${response.status}): ${text.slice(0, 500)}`);
      }

      return (await response.json()) as T;
    } catch (error) {
      if ((error as Error).name === "AbortError") {
        throw new Error(`Provider request timed out after ${this.timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Perform a GET request with a timeout and normalized error handling.
   */
  protected async get<T>(url: string, headers: Record<string, string>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: { "Content-Type": "application/json", ...headers },
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new Error(`Upstream provider error (${response.status}): ${text.slice(0, 500)}`);
      }

      return (await response.json()) as T;
    } catch (error) {
      if ((error as Error).name === "AbortError") {
        throw new Error(`Provider request timed out after ${this.timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Build a canonical OpenAI-format response from raw provider output.
   */
  protected buildResponse(
    id: string,
    model: string,
    content: string,
    usage: { promptTokens: number; completionTokens: number },
    finishReason: string | null = "stop"
  ): ChatCompletionResponse {
    return {
      id,
      object: "chat.completion",
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [
        {
          index: 0,
          message: { role: "assistant", content },
          finish_reason: finishReason,
        },
      ],
      usage: {
        prompt_tokens: usage.promptTokens,
        completion_tokens: usage.completionTokens,
        total_tokens: usage.promptTokens + usage.completionTokens,
      },
    };
  }

  /**
   * Extract the system prompt from messages (used by Anthropic/Gemini).
   */
  protected extractSystemPrompt(messages: ChatMessage[]): string {
    return messages
      .filter((m) => m.role === "system")
      .map((m) => m.content)
      .join("\n");
  }

  /**
   * Extract non-system messages (used by Anthropic/Gemini).
   */
  protected extractConversation(messages: ChatMessage[]): ChatMessage[] {
    return messages.filter((m) => m.role !== "system");
  }
}