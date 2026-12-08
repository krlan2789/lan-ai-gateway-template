import type { IProviderRepository } from "../../domain/interfaces/IProviderRepository";
import type { Provider } from "../../domain/entities/Provider";
import { ProviderClientFactory } from "../../infrastructure/clients/ProviderClientFactory";
import type { IApiKeyCipher } from "../../domain/interfaces/IApiKeyCipher";
import type { DiscoveredModel, ModelDiscoveryResult } from "../../types/ai-gateway";

/**
 * ModelDiscoveryService — discovers available models from provider APIs
 * and upserts them to the database.
 */
export class ModelDiscoveryService {
  constructor(
    private repository: IProviderRepository,
    private readonly cipher: IApiKeyCipher,
  ) {}

  /**
   * Discover models from a provider's API and upsert them to the database.
   * Returns detailed result with counts of discovered, created, updated, and errors.
   * 
   * @param providerId - The provider ID
   * @param validateModels - If true, test each model with a minimal request to verify it's usable (slower but more accurate)
   */
  async discoverAndUpsertModels(providerId: string, validateModels = false): Promise<ModelDiscoveryResult> {
    const result: ModelDiscoveryResult = {
      discovered: 0,
      created: 0,
      updated: 0,
      errors: [],
    };

    try {
      // Get provider with decrypted API key
      const providerWithKey = await this.getProviderWithKey(providerId);
      if (!providerWithKey) {
        result.errors.push(`Provider ${providerId} not found`);
        return result;
      }

      // Create provider client
      const client = ProviderClientFactory.create(providerWithKey.provider, providerWithKey.apiKey);

      // Discover models from provider API
      let discoveredModels: DiscoveredModel[];
      try {
        discoveredModels = await client.discoverModels();
        result.discovered = discoveredModels.length;
      } catch (error) {
        const errorMsg = `Failed to discover models from ${providerWithKey.provider.type} provider: ${(error as Error).message}`;
        result.errors.push(errorMsg);
        return result;
      }

      // Get existing model mappings for this provider (needed for validation and upsert)
      const existingModels = await this.repository.findModelsByProvider(providerId);
      const existingModelMap = new Map(existingModels.map((m) => [m.modelId, m]));

      // Optionally validate each model by making a test request
      if (validateModels) {
        const validatedModels: DiscoveredModel[] = [];
        for (const model of discoveredModels) {
          try {
            const testResult = await client.testConnection();
            if (testResult.success) {
              validatedModels.push(model);
            } else {
              result.errors.push(`Model ${model.modelId} validation failed: ${testResult.error}`);
              // Mark existing model as inactive if validation fails
              await this.markModelInactive(providerId, model.modelId, existingModelMap);
            }
          } catch (error) {
            result.errors.push(`Model ${model.modelId} validation error: ${(error as Error).message}`);
            // Mark existing model as inactive if validation errors
            await this.markModelInactive(providerId, model.modelId, existingModelMap);
          }
        }
        discoveredModels = validatedModels;
      }

      // Upsert each discovered model
      for (const discovered of discoveredModels) {
        try {
          const existing = existingModelMap.get(discovered.modelId);

          if (existing) {
            // Update existing model mapping (preserve tier, isDefault, etc.)
            await this.repository.updateModel(providerId, existing.id, {
              maxTokens: discovered.maxTokens ?? existing.maxTokens ?? undefined,
              supportsTools: discovered.supportsTools ?? existing.supportsTools,
              supportsVision: discovered.supportsVision ?? existing.supportsVision,
              isActive: true, // Re-activate if it was inactive
            });
            result.updated++;
          } else {
            // Create new model mapping with default tier
            await this.repository.createModel(providerId, {
              modelId: discovered.modelId,
              tier: "BALANCED",
              maxTokens: discovered.maxTokens ?? undefined,
              supportsTools: discovered.supportsTools,
              supportsVision: discovered.supportsVision,
              isActive: true,
              isDefault: false,
            });
            result.created++;
          }
        } catch (error) {
          result.errors.push(`Failed to upsert model ${discovered.modelId}: ${(error as Error).message}`);
          // Mark model as inactive when upsert fails
          await this.markModelInactive(providerId, discovered.modelId, existingModelMap);
        }
      }

      // Note: We intentionally do NOT delete models that exist in DB but not in provider response
      // This preserves custom model mappings that the admin may have added manually

      return result;
    } catch (error) {
      result.errors.push(`Unexpected error during model discovery: ${(error as Error).message}`);
      return result;
    }
  }

  /**
   * Get provider with decrypted API key for making API calls.
   */
  private async getProviderWithKey(providerId: string): Promise<{ provider: Provider; apiKey: string } | null> {
    const provider = await this.repository.findById(providerId);
    if (!provider) return null;

    try {
      const apiKey = await this.cipher.decrypt(provider.apiKeyEncrypted, provider.apiKeyIv);
      return { provider, apiKey };
    } catch (error) {
      throw new Error(`Failed to decrypt API key for provider ${providerId}: ${(error as Error).message}`);
    }
  }

  /**
   * Mark a model as inactive in the database.
   * If the model exists, update it to isActive: false.
   * If the model doesn't exist, create it with isActive: false.
   */
  private async markModelInactive(
    providerId: string,
    modelId: string,
    existingModelMap: Map<string, { id: string; modelId: string; isActive: boolean }>
  ): Promise<void> {
    const existing = existingModelMap.get(modelId);

    if (existing) {
      // Update existing model to inactive
      try {
        await this.repository.updateModel(providerId, existing.id, {
          isActive: false,
        });
      } catch (error) {
        // Log but don't throw - we already recorded the original error
        console.error(`Failed to mark model ${modelId} as inactive:`, error);
      }
    } else {
      // Create new model as inactive (so it exists in DB but can't be used)
      try {
        await this.repository.createModel(providerId, {
          modelId,
          tier: "BALANCED",
          maxTokens: undefined,
          supportsTools: false,
          supportsVision: false,
          isActive: false,
          isDefault: false,
        });
        // Add to map so we don't try to create it again
        existingModelMap.set(modelId, { id: "", modelId, isActive: false });
      } catch (error) {
        // Log but don't throw - we already recorded the original error
        console.error(`Failed to create inactive model ${modelId}:`, error);
      }
    }
  }
}