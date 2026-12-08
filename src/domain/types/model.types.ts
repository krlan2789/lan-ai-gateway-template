import { t } from "elysia";
import type { Static } from "elysia";

/**
 * Model tier enum — fallback routing only falls back between
 * providers that expose models of the same tier.
 */
export const ModelTier = t.Union([
  t.Literal("FAST"),
  t.Literal("BALANCED"),
  t.Literal("POWERFUL"),
  t.Literal("REASONING"),
]);

export type ModelTier = Static<typeof ModelTier>;

export const MODEL_TIERS: ModelTier[] = ["FAST", "BALANCED", "POWERFUL", "REASONING"];

/**
 * Create model mapping DTO — maps a provider model id to a tier.
 */
export const CreateModelDTO = t.Object({
  modelId: t.String({ minLength: 1, maxLength: 200 }),
  tier: ModelTier,
  maxTokens: t.Optional(t.Number({ minimum: 1 })),
  supportsTools: t.Optional(t.Boolean({ default: false })),
  supportsVision: t.Optional(t.Boolean({ default: false })),
  isActive: t.Optional(t.Boolean({ default: true })),
  isDefault: t.Optional(t.Boolean({ default: false })),
});

export type CreateModelDTO = Static<typeof CreateModelDTO>;

export const UpdateModelDTO = t.Partial(CreateModelDTO);
export type UpdateModelDTO = Static<typeof UpdateModelDTO>;

/**
 * Model mapping response shape.
 */
export interface ModelResponse {
  id: string;
  providerId: string;
  modelId: string;
  tier: ModelTier;
  maxTokens: number | null;
  supportsTools: boolean;
  supportsVision: boolean;
  isActive: boolean;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Model listing shape used by GET /gateway/models — joins provider info
 * and circuit breaker state.
 */
export interface GatewayModel {
  id: string;
  provider: string;
  providerName: string;
  tier: ModelTier;
  maxTokens: number | null;
  supportsTools: boolean;
  supportsVision: boolean;
  isActive: boolean;
  circuitState: string;
  priority: number;
}