import type { ChatCompletionRequest, ChatCompletionResponse } from "../types/gateway.types";
import type { ProviderType } from "../types/provider.types";
import type { DiscoveredModel } from "../types/discovery.types";

/**
 * Provider client contract.
 * Every provider client extends BaseAIClient and implements these methods,
 * normalizing requests to OpenAI chat format and denormalizing responses.
 */
export interface IProviderClient {
  readonly providerType: ProviderType;

  /** Send a chat completion request (OpenAI canonical format). */
  chat(request: ChatCompletionRequest): Promise<ChatCompletionResponse>;

  /** Test connectivity with a minimal prompt. */
  testConnection(): Promise<{ success: boolean; latencyMs: number; output: string; error?: string }>;

  /** Discover available models from the provider API. */
  discoverModels(): Promise<DiscoveredModel[]>;
}