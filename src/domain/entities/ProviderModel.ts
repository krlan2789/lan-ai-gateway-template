import type { ModelTier } from "../types/model.types";

/**
 * AI Provider Model mapping domain entity.
 * Maps a provider model id to a tier for fallback routing.
 */
export class ProviderModel {
  constructor(
    public readonly id: string,
    public readonly providerId: string,
    public readonly modelId: string,
    public readonly tier: ModelTier,
    public readonly maxTokens: number | null,
    public readonly supportsTools: boolean,
    public readonly supportsVision: boolean,
    public readonly isActive: boolean,
    public readonly isDefault: boolean,
    public readonly createdAt: Date,
    public readonly updatedAt: Date
  ) {}
}