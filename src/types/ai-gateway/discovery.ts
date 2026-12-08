import { t, type Static } from 'elysia';

/**
 * Discovered model from provider API.
 * Normalized format across all provider types.
 */
export const DiscoveredModel = t.Object({
  modelId: t.String({ minLength: 1, maxLength: 200 }),
  maxTokens: t.Optional(t.Number({ minimum: 1 })),
  supportsTools: t.Optional(t.Boolean({ default: false })),
  supportsVision: t.Optional(t.Boolean({ default: false })),
});

export type DiscoveredModel = Static<typeof DiscoveredModel>;

/**
 * Result of model discovery operation.
 */
export const ModelDiscoveryResult = t.Object({
  discovered: t.Number({ minimum: 0, description: 'Total models discovered from provider API' }),
  created: t.Number({ minimum: 0, description: 'New model mappings created' }),
  updated: t.Number({ minimum: 0, description: 'Existing model mappings updated' }),
  errors: t.Array(t.String(), { description: 'Errors encountered during discovery' }),
});

export type ModelDiscoveryResult = Static<typeof ModelDiscoveryResult>;