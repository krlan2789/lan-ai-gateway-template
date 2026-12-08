import type { IProviderRepository } from "../../domain/interfaces/IProviderRepository";
import type { CreateProviderDTO, UpdateProviderDTO, ProviderResponse, AdminProviderListItem, CreateModelDTO, UpdateModelDTO, ModelResponse, ModelDiscoveryResult } from "../../types/ai-gateway";
import { MODEL_TIERS } from "../../types/ai-gateway/models";
import { PROVIDER_TYPES } from "../../types/ai-gateway/providers";
import type { IApiKeyCipher } from "../../domain/interfaces/IApiKeyCipher";
import { ProviderNotFoundError } from "../../domain/errors/ProviderNotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";
import { ModelDiscoveryService } from "./ModelDiscoveryService";

/**
 * ProviderRegistryService — CRUD operations for AI providers and model
 * mappings, including AES-GCM encryption/decryption of API keys.
 */
export class ProviderRegistryService {
  private readonly modelDiscovery: ModelDiscoveryService;

  constructor(
    private repository: IProviderRepository,
    private readonly cipher: IApiKeyCipher,
  ) {
    this.modelDiscovery = new ModelDiscoveryService(repository, cipher);
  }

  async listProviders(): Promise<ProviderResponse[]> {
    const providers = await this.repository.findAll();
    return Promise.all(
      providers.map(async (p) => {
        const models = await this.repository.findModelsByProvider(p.id);
        return {
          ...this.toResponse(p),
          modelsCount: models.length,
          activeModelsCount: models.filter((m) => m.isActive).length,
        };
      })
    );
  }

  /**
   * List providers in the admin format specified by the API spec.
   * Returns a flattened view of each provider with its default model.
   */
  async listProvidersAdmin(): Promise<AdminProviderListItem[]> {
    const providers = await this.repository.findAll();
    const result: AdminProviderListItem[] = [];

    for (const provider of providers) {
      const models = await this.repository.findModelsByProvider(provider.id);
      const defaultModel = models.find((m) => m.isDefault) ?? models[0] ?? null;

      result.push({
        id: provider.id,
        provider: provider.type,
        model: defaultModel?.modelId ?? null,
        isActive: provider.isActive,
        isDefault: defaultModel?.isDefault ?? false,
        priority: provider.priority,
        createdAt: provider.createdAt,
        updatedAt: provider.updatedAt,
      });
    }

    return result;
  }

  async getProvider(id: string): Promise<ProviderResponse> {
    const provider = await this.repository.findById(id);
    if (!provider) throw new ProviderNotFoundError(id);
    return this.toResponse(provider);
  }

  async createProvider(dto: CreateProviderDTO): Promise<ProviderResponse> {
    this.validateProvider(dto);

    const existing = await this.repository.findByName(dto.name);
    if (existing) {
      throw new ValidationError(`Provider "${dto.name}" already exists`);
    }

    const encrypted = await this.cipher.encrypt(dto.apiKey);
    const provider = await this.repository.create(dto, encrypted);

    // Auto-discover models on provider create (fire-and-forget with error logging)
    this.modelDiscovery.discoverAndUpsertModels(provider.id).catch((error) => {
      console.error(`Auto model discovery failed for provider ${provider.id}:`, error);
    });

    return this.toResponse(provider);
  }

  async updateProvider(id: string, dto: UpdateProviderDTO): Promise<ProviderResponse> {
    const provider = await this.repository.findById(id);
    if (!provider) throw new ProviderNotFoundError(id);

    if (dto.name !== undefined && dto.name !== provider.name) {
      const existing = await this.repository.findByName(dto.name);
      if (existing && existing.id !== id) {
        throw new ValidationError(`Provider "${dto.name}" already exists`);
      }
    }

    let encrypted: { ciphertext: string; iv: string } | undefined;
    const shouldTriggerDiscovery = dto.apiKey !== undefined || dto.baseUrl !== undefined;
    if (dto.apiKey !== undefined) {
      encrypted = await this.cipher.encrypt(dto.apiKey);
    }

    const updated = await this.repository.update(id, dto, encrypted);

    // Auto-discover models on provider update if apiKey or baseUrl changed (fire-and-forget with error logging)
    if (shouldTriggerDiscovery) {
      this.modelDiscovery.discoverAndUpsertModels(id).catch((error) => {
        console.error(`Auto model discovery failed for provider ${id}:`, error);
      });
    }

    return this.toResponse(updated);
  }

  async deactivateProvider(id: string): Promise<ProviderResponse> {
    const provider = await this.repository.deactivate(id);
    return this.toResponse(provider);
  }

  async deleteProvider(id: string): Promise<void> {
    await this.repository.delete(id);
  }

  async listModels(providerId: string): Promise<ModelResponse[]> {
    const provider = await this.repository.findById(providerId);
    if (!provider) throw new ProviderNotFoundError(providerId);
    const models = await this.repository.findModelsByProvider(providerId);
    return models.map((m) => this.toModelResponse(m));
  }

  async addModel(providerId: string, dto: CreateModelDTO): Promise<ModelResponse> {
    const provider = await this.repository.findById(providerId);
    if (!provider) throw new ProviderNotFoundError(providerId);

    if (!MODEL_TIERS.includes(dto.tier)) {
      throw new ValidationError(`Invalid tier "${dto.tier}". Must be one of: ${MODEL_TIERS.join(", ")}`);
    }

    const existing = await this.repository.findModelByProviderAndId(providerId, dto.modelId);
    if (existing) {
      throw new ValidationError(`Model "${dto.modelId}" already mapped for this provider`);
    }

    const model = await this.repository.createModel(providerId, dto);
    return this.toModelResponse(model);
  }

  async updateModel(providerId: string, modelId: string, dto: UpdateModelDTO): Promise<ModelResponse> {
    const provider = await this.repository.findById(providerId);
    if (!provider) throw new ProviderNotFoundError(providerId);

    if (dto.tier !== undefined && !MODEL_TIERS.includes(dto.tier)) {
      throw new ValidationError(`Invalid tier "${dto.tier}". Must be one of: ${MODEL_TIERS.join(", ")}`);
    }

    const model = await this.repository.updateModel(providerId, modelId, dto);
    return this.toModelResponse(model);
  }

  async removeModel(providerId: string, modelId: string): Promise<void> {
    await this.repository.deleteModel(providerId, modelId);
  }

  /**
   * Manually trigger model discovery and upsert for a provider.
   * Returns detailed result with counts of discovered, created, updated, and errors.
   * Validates each model to ensure it's actually usable (slower but more accurate).
   */
  async syncModels(providerId: string): Promise<ModelDiscoveryResult> {
    const provider = await this.repository.findById(providerId);
    if (!provider) throw new ProviderNotFoundError(providerId);

    return this.modelDiscovery.discoverAndUpsertModels(providerId, true);
  }

  private validateProvider(dto: CreateProviderDTO): void {
    if (!PROVIDER_TYPES.includes(dto.type)) {
      throw new ValidationError(`Invalid provider type "${dto.type}". Must be one of: ${PROVIDER_TYPES.join(", ")}`);
    }
    if (dto.type === "CUSTOM_OPENAI" && !dto.baseUrl) {
      throw new ValidationError("CUSTOM_OPENAI providers require a baseUrl");
    }
  }

  private toResponse(provider: {
    id: string;
    name: string;
    displayName: string;
    type: string;
    baseUrl: string | null;
    isActive: boolean;
    priority: number;
    config: Record<string, unknown>;
    createdAt: Date;
    updatedAt: Date;
  }): ProviderResponse {
    return {
      id: provider.id,
      name: provider.name,
      displayName: provider.displayName,
      type: provider.type as ProviderResponse["type"],
      baseUrl: provider.baseUrl,
      isActive: provider.isActive,
      priority: provider.priority,
      config: provider.config,
      createdAt: provider.createdAt,
      updatedAt: provider.updatedAt,
    };
  }

  private toModelResponse(model: {
    id: string;
    providerId: string;
    modelId: string;
    tier: string;
    maxTokens: number | null;
    supportsTools: boolean;
    supportsVision: boolean;
    isActive: boolean;
    isDefault: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): ModelResponse {
    return {
      id: model.id,
      providerId: model.providerId,
      modelId: model.modelId,
      tier: model.tier as ModelResponse["tier"],
      maxTokens: model.maxTokens,
      supportsTools: model.supportsTools,
      supportsVision: model.supportsVision,
      isActive: model.isActive,
      isDefault: model.isDefault,
      createdAt: model.createdAt,
      updatedAt: model.updatedAt,
    };
  }
}