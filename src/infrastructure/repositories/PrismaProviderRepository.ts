import type { GatewayPrismaClient } from "../../lib/prisma";
import type { IProviderRepository } from "../../domain/interfaces/IProviderRepository";
import { Provider } from "../../domain/entities/Provider";
import { ProviderModel } from "../../domain/entities/ProviderModel";
import type { CreateProviderDTO, UpdateProviderDTO } from "../../domain/types/provider.types";
import type { CreateModelDTO, UpdateModelDTO } from "../../domain/types/model.types";
import type { ModelTier } from "../../domain/types/model.types";
import { ProviderNotFoundError } from "../../domain/errors/ProviderNotFoundError";
import { ModelNotFoundError } from "../../domain/errors/ModelNotFoundError";

/**
 * Prisma-backed implementation of IProviderRepository.
 * Maps database rows to domain entities. Encryption/decryption of API keys
 * is handled by the application layer — this repository only stores the
 * ciphertext + IV pair.
 */
export class PrismaProviderRepository implements IProviderRepository {
  constructor(private readonly prisma: GatewayPrismaClient) {}

  async findAll(): Promise<Provider[]> {
    const rows = await this.prisma.aiProvider.findMany({
      orderBy: [{ priority: "asc" }, { name: "asc" }],
      include: { _count: { select: { models: true } } },
    });
    return rows.map((row) => this.toEntity(row));
  }

  async findById(id: string): Promise<Provider | null> {
    const row = await this.prisma.aiProvider.findUnique({ where: { id } });
    return row ? this.toEntity(row) : null;
  }

  async findByName(name: string): Promise<Provider | null> {
    const row = await this.prisma.aiProvider.findUnique({ where: { name } });
    return row ? this.toEntity(row) : null;
  }

  async findActive(): Promise<Provider[]> {
    const rows = await this.prisma.aiProvider.findMany({
      where: { is_active: true },
      orderBy: [{ priority: "asc" }, { name: "asc" }],
    });
    return rows.map((row) => this.toEntity(row));
  }

  async create(dto: CreateProviderDTO, encrypted: { ciphertext: string; iv: string }): Promise<Provider> {
    const row = await this.prisma.aiProvider.create({
      data: {
        name: dto.name,
        display_name: dto.displayName,
        type: dto.type,
        base_url: dto.baseUrl ?? null,
        api_key_encrypted: encrypted.ciphertext,
        api_key_iv: encrypted.iv,
        is_active: true,
        priority: dto.priority ?? 100,
        config: (dto.config ?? {}) as object,
      },
    });
    return this.toEntity(row);
  }

  async update(id: string, dto: UpdateProviderDTO, encrypted?: { ciphertext: string; iv: string }): Promise<Provider> {
    const existing = await this.prisma.aiProvider.findUnique({ where: { id } });
    if (!existing) throw new ProviderNotFoundError(id);

    const row = await this.prisma.aiProvider.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.displayName !== undefined && { display_name: dto.displayName }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.baseUrl !== undefined && { base_url: dto.baseUrl }),
        ...(dto.priority !== undefined && { priority: dto.priority }),
        ...(dto.config !== undefined && { config: dto.config as object }),
        ...(encrypted && {
          api_key_encrypted: encrypted.ciphertext,
          api_key_iv: encrypted.iv,
        }),
      },
    });
    return this.toEntity(row);
  }

  async deactivate(id: string): Promise<Provider> {
    const existing = await this.prisma.aiProvider.findUnique({ where: { id } });
    if (!existing) throw new ProviderNotFoundError(id);

    const row = await this.prisma.aiProvider.update({
      where: { id },
      data: { is_active: false },
    });
    return this.toEntity(row);
  }

  async delete(id: string): Promise<void> {
    const existing = await this.prisma.aiProvider.findUnique({ where: { id } });
    if (!existing) throw new ProviderNotFoundError(id);
    await this.prisma.aiProvider.delete({ where: { id } });
  }

  async findModelsByProvider(providerId: string): Promise<ProviderModel[]> {
    const rows = await this.prisma.aiProviderModel.findMany({
      where: { provider_id: providerId },
      orderBy: { model_id: "asc" },
    });
    return rows.map((row) => this.toModelEntity(row));
  }

  async findActiveModelsByTier(tier: ModelTier): Promise<Array<{ provider: Provider; model: ProviderModel }>> {
    const rows = await this.prisma.aiProviderModel.findMany({
      where: { tier, is_active: true, provider: { is_active: true } },
      include: { provider: true },
      orderBy: { provider: { priority: "asc" } },
    });
    return rows.map((row) => ({
      provider: this.toEntity(row.provider),
      model: this.toModelEntity(row),
    }));
  }

  async findModelByProviderAndId(providerId: string, modelId: string): Promise<ProviderModel | null> {
    const row = await this.prisma.aiProviderModel.findUnique({
      where: { provider_id_model_id: { provider_id: providerId, model_id: modelId } },
    });
    return row ? this.toModelEntity(row) : null;
  }

  async createModel(providerId: string, dto: CreateModelDTO): Promise<ProviderModel> {
    const provider = await this.prisma.aiProvider.findUnique({ where: { id: providerId } });
    if (!provider) throw new ProviderNotFoundError(providerId);

    const row = await this.prisma.aiProviderModel.create({
      data: {
        provider_id: providerId,
        model_id: dto.modelId,
        tier: dto.tier,
        max_tokens: dto.maxTokens ?? null,
        supports_tools: dto.supportsTools ?? false,
        supports_vision: dto.supportsVision ?? false,
        is_active: dto.isActive ?? true,
        is_default: dto.isDefault ?? false,
      },
    });
    return this.toModelEntity(row);
  }

  async updateModel(providerId: string, modelId: string, dto: UpdateModelDTO): Promise<ProviderModel> {
    const existing = await this.prisma.aiProviderModel.findUnique({
      where: { id: modelId },
    });
    if (!existing || existing.provider_id !== providerId) throw new ModelNotFoundError(modelId);

    const row = await this.prisma.aiProviderModel.update({
      where: { id: modelId },
      data: {
        ...(dto.modelId !== undefined && { model_id: dto.modelId }),
        ...(dto.tier !== undefined && { tier: dto.tier }),
        ...(dto.maxTokens !== undefined && { max_tokens: dto.maxTokens }),
        ...(dto.supportsTools !== undefined && { supports_tools: dto.supportsTools }),
        ...(dto.supportsVision !== undefined && { supports_vision: dto.supportsVision }),
        ...(dto.isActive !== undefined && { is_active: dto.isActive }),
        ...(dto.isDefault !== undefined && { is_default: dto.isDefault }),
      },
    });
    return this.toModelEntity(row);
  }

  async deleteModel(providerId: string, modelId: string): Promise<void> {
    const existing = await this.prisma.aiProviderModel.findUnique({
      where: { id: modelId },
    });
    if (!existing || existing.provider_id !== providerId) throw new ModelNotFoundError(modelId);
    await this.prisma.aiProviderModel.delete({
      where: { id: modelId },
    });
  }

  private toEntity(row: {
    id: string;
    name: string;
    display_name: string;
    type: string;
    base_url: string | null;
    api_key_encrypted: string;
    api_key_iv: string;
    is_active: boolean;
    priority: number;
    config: unknown;
    created_at: Date;
    updated_at: Date;
  }): Provider {
    return new Provider(
      row.id,
      row.name,
      row.display_name,
      row.type as Provider["type"],
      row.base_url,
      row.is_active,
      row.priority,
      (row.config ?? {}) as Record<string, unknown>,
      row.created_at,
      row.updated_at,
      row.api_key_encrypted,
      row.api_key_iv
    );
  }

  private toModelEntity(row: {
    id: string;
    provider_id: string;
    model_id: string;
    tier: string;
    max_tokens: number | null;
    supports_tools: boolean;
    supports_vision: boolean;
    is_active: boolean;
    is_default: boolean;
    created_at: Date;
    updated_at: Date;
  }): ProviderModel {
    return new ProviderModel(
      row.id,
      row.provider_id,
      row.model_id,
      row.tier as ProviderModel["tier"],
      row.max_tokens,
      row.supports_tools,
      row.supports_vision,
      row.is_active,
      row.is_default,
      row.created_at,
      row.updated_at
    );
  }
}