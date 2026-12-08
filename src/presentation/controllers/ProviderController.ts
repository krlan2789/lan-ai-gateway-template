import { ProviderRegistryService } from "../../application/services/ProviderRegistryService";
import { ProxyService } from "../../application/services/ProxyService";
import type { CreateProviderDTO, UpdateProviderDTO, CreateModelDTO, UpdateModelDTO } from "../../types/ai-gateway";
import { successResponse, errorResponse } from "../../lib/response";
import { GatewayError } from "../../domain/errors/GatewayError";

/**
 * ProviderController - thin presentation layer for admin provider management.
 * Delegates to ProviderRegistryService and ProxyService.
 */
export class ProviderController {
  constructor(
    private registry: ProviderRegistryService,
    private proxy: ProxyService
  ) {}

  async listProviders() {
    try {
      const data = await this.registry.listProviders();
      return successResponse("Providers retrieved", data);
    } catch (e) {
      return this.handleError(e, "Failed to retrieve providers");
    }
  }

  async getProvider(id: string) {
    try {
      const data = await this.registry.getProvider(id);
      return successResponse("Provider retrieved", data);
    } catch (e) {
      return this.handleError(e, "Failed to retrieve provider");
    }
  }

  async createProvider(dto: CreateProviderDTO) {
    try {
      const data = await this.registry.createProvider(dto);
      return successResponse("Provider created", data);
    } catch (e) {
      return this.handleError(e, "Failed to create provider");
    }
  }

  async updateProvider(id: string, dto: UpdateProviderDTO) {
    try {
      const data = await this.registry.updateProvider(id, dto);
      return successResponse("Provider updated", data);
    } catch (e) {
      return this.handleError(e, "Failed to update provider");
    }
  }

  async deactivateProvider(id: string) {
    try {
      const data = await this.registry.deactivateProvider(id);
      return successResponse("Provider deactivated", data);
    } catch (e) {
      return this.handleError(e, "Failed to deactivate provider");
    }
  }

  async deleteProvider(id: string) {
    try {
      await this.registry.deleteProvider(id);
      return successResponse("Provider deleted");
    } catch (e) {
      return this.handleError(e, "Failed to delete provider");
    }
  }

  async listModels(providerId: string) {
    try {
      const data = await this.registry.listModels(providerId);
      return successResponse("Models retrieved", data);
    } catch (e) {
      return this.handleError(e, "Failed to retrieve models");
    }
  }

  async addModel(providerId: string, dto: CreateModelDTO) {
    try {
      const data = await this.registry.addModel(providerId, dto);
      return successResponse("Model mapping created", data);
    } catch (e) {
      return this.handleError(e, "Failed to create model mapping");
    }
  }

  async updateModel(providerId: string, modelId: string, dto: UpdateModelDTO) {
    try {
      const data = await this.registry.updateModel(providerId, modelId, dto);
      return successResponse("Model mapping updated", data);
    } catch (e) {
      return this.handleError(e, "Failed to update model mapping");
    }
  }

  async removeModel(providerId: string, modelId: string) {
    try {
      await this.registry.removeModel(providerId, modelId);
      return successResponse("Model mapping removed");
    } catch (e) {
      return this.handleError(e, "Failed to remove model mapping");
    }
  }

  async testProvider(providerId: string) {
    try {
      const data = await this.proxy.testProvider(providerId);
      return successResponse(
        data.success ? "Provider test successful" : "Provider test failed",
        data
      );
    } catch (e) {
      return this.handleError(e, "Failed to test provider");
    }
  }

  async testUnsavedProvider(dto: CreateProviderDTO) {
    try {
      const data = await this.proxy.testUnsavedProvider(dto);
      return successResponse(
        data.success ? "Provider test successful" : "Provider test failed",
        data
      );
    } catch (e) {
      return this.handleError(e, "Failed to test provider");
    }
  }

  async syncModels(providerId: string) {
    try {
      const data = await this.registry.syncModels(providerId);
      const message = data.errors.length > 0
        ? "Model sync completed with errors"
        : "Model sync completed";
      return successResponse(message, data);
    } catch (e) {
      return this.handleError(e, "Failed to sync models");
    }
  }

  private handleError(e: unknown, fallback: string) {
    if (e instanceof GatewayError) {
      return errorResponse(e.message, { code: e.code });
    }
    return errorResponse(fallback, { code: "INTERNAL_ERROR" });
  }
}