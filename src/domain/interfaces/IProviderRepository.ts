import type { Provider } from "../entities/Provider";
import type { ProviderModel } from "../entities/ProviderModel";
import type { CreateProviderDTO, UpdateProviderDTO } from "../types/provider.types";
import type { CreateModelDTO, UpdateModelDTO } from "../types/model.types";
import type { ModelTier } from "../types/model.types";

/**
 * Repository contract for AI provider persistence.
 * Implemented by PrismaProviderRepository in the infrastructure layer.
 */
export interface IProviderRepository {
  findAll(): Promise<Provider[]>;
  findById(id: string): Promise<Provider | null>;
  findByName(name: string): Promise<Provider | null>;
  findActive(): Promise<Provider[]>;
  create(dto: CreateProviderDTO, encrypted: { ciphertext: string; iv: string }): Promise<Provider>;
  update(id: string, dto: UpdateProviderDTO, encrypted?: { ciphertext: string; iv: string }): Promise<Provider>;
  deactivate(id: string): Promise<Provider>;
  delete(id: string): Promise<void>;

  findModelsByProvider(providerId: string): Promise<ProviderModel[]>;
  findActiveModelsByTier(tier: ModelTier): Promise<Array<{ provider: Provider; model: ProviderModel }>>;
  findModelByProviderAndId(providerId: string, modelId: string): Promise<ProviderModel | null>;
  createModel(providerId: string, dto: CreateModelDTO): Promise<ProviderModel>;
  updateModel(providerId: string, modelId: string, dto: UpdateModelDTO): Promise<ProviderModel>;
  deleteModel(providerId: string, modelId: string): Promise<void>;
}