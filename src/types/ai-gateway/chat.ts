import { t, type Static } from 'elysia';
import type { ModelTier } from './models';

/**
 * AI Gateway Chat Types - Elysia validation schemas and interfaces
 * Core chat completion types for the AI Gateway proxy
 */

/**
 * Canonical chat message format (OpenAI-compatible).
 */
export const ChatMessageSchema = t.Object({
  role: t.Union([
    t.Literal('system'),
    t.Literal('user'),
    t.Literal('assistant'),
  ]),
  content: t.String(),
});

export type ChatMessage = Static<typeof ChatMessageSchema>;

/**
 * Tool definition for function calling (OpenAI-compatible).
 */
export const ChatToolSchema = t.Object({
  type: t.Literal('function'),
  function: t.Object({
    name: t.String(),
    description: t.Optional(t.String()),
    parameters: t.Optional(t.Record(t.String(), t.Any())),
  }),
});

export type ChatTool = Static<typeof ChatToolSchema>;

/**
 * Gateway chat request — the unified proxy payload.
 */
export const GatewayChatRequest = t.Object({
  messages: t.Array(ChatMessageSchema, { minItems: 1 }),
  model: t.Optional(t.String({ description: 'Specific model id (overrides tier routing)' })),
  tier: t.Optional(
    t.Union([
      t.Literal('FAST'),
      t.Literal('BALANCED'),
      t.Literal('POWERFUL'),
      t.Literal('REASONING'),
    ], { default: 'BALANCED' })
  ),
  maxTokens: t.Optional(t.Number({ minimum: 1, maximum: 32768 })),
  temperature: t.Optional(t.Number({ minimum: 0, maximum: 2 })),
  stream: t.Optional(t.Boolean({ default: false })),
  tools: t.Optional(t.Array(ChatToolSchema)),
  metadata: t.Optional(t.Record(t.String(), t.Any())),
});

export type GatewayChatRequest = Static<typeof GatewayChatRequest>;

/**
 * Normalized chat completion request passed to provider clients.
 */
export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  stream?: boolean;
  tools?: ChatTool[];
}

/**
 * Normalized chat completion response returned by provider clients.
 */
export interface ChatCompletionResponse {
  id: string;
  object: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: { role: string; content: string };
    finish_reason: string | null;
  }>;
  usage: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

/**
 * Routing decision metadata attached to every gateway response.
 */
export interface RoutingMetadata {
  provider: string;
  providerName: string;
  model: string;
  tier: ModelTier;
  fallbackUsed: boolean;
  latencyMs: number;
  attempts: number;
}

/**
 * Result of a routed chat request.
 */
export interface GatewayChatResult {
  completion: ChatCompletionResponse;
  metadata: RoutingMetadata;
}

/**
 * Provider health summary used by GET /gateway/health.
 */
export interface ProviderHealth {
  id: string;
  name: string;
  isActive: boolean;
  priority: number;
  circuitBreaker: {
    state: string;
    failureCount: number;
    successCount: number;
    lastFailureAt: Date | null;
    nextAttemptAt: Date | null;
  };
  modelsCount: number;
  activeModelsCount: number;
}

/**
 * Provider test result used by POST /admin/providers/:id/test.
 */
export interface ProviderTestResult {
  provider: string;
  model: string;
  success: boolean;
  latencyMs: number;
  output: string;
  error: string | null;
}