import type { IProviderRepository } from "../../domain/interfaces/IProviderRepository";
import type { ICircuitBreaker } from "../../domain/interfaces/ICircuitBreaker";
import { RoutingService } from "./RoutingService";
import { ProviderClientFactory } from "../../infrastructure/clients/ProviderClientFactory";
import { OPENCODE_V2_DEFAULT_TEST_MODEL } from "../../infrastructure/clients/OpenCodeV2Client";
import type { IApiKeyCipher } from "../../domain/interfaces/IApiKeyCipher";
import { Provider } from "../../domain/entities/Provider";
import type {
  ChatCompletionRequest,
  GatewayChatRequest,
  GatewayChatResult,
  ProviderHealth,
  ProviderTestResult,
  GatewayModel,
  ModelTier,
  CreateProviderDTO,
} from "../../types/ai-gateway";
import { ProviderNotFoundError } from "../../domain/errors/ProviderNotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";

/**
 * ProxyService — the unified gateway facade.
 *
 * Normalizes incoming requests to the canonical OpenAI chat format, routes
 * them through RoutingService, and denormalizes responses into the standard
 * gateway envelope with routing metadata.
 */
export class ProxyService {
  private routing: RoutingService;

  constructor(
    private repository: IProviderRepository,
    private circuitBreaker: ICircuitBreaker,
    private readonly cipher: IApiKeyCipher,
  ) {
    this.routing = new RoutingService(repository, circuitBreaker, cipher);
  }

  /**
   * Route a chat completion request with automatic fallback.
   */
  async chat(request: GatewayChatRequest): Promise<GatewayChatResult> {
    const tier: ModelTier = request.tier ?? "BALANCED";

    const normalized: ChatCompletionRequest = {
      model: request.model ?? "",
      messages: request.messages,
      maxTokens: request.maxTokens,
      temperature: request.temperature,
      stream: request.stream ?? false,
      tools: request.tools,
    };

    return this.routing.route(normalized, tier);
  }

  /**
   * List available models with provider, tier, and circuit state.
   */
  async listModels(filters: {
    provider?: string;
    tier?: ModelTier;
    isActive?: boolean;
    supportsTools?: boolean;
    supportsVision?: boolean;
  }): Promise<GatewayModel[]> {
    const providers = await this.repository.findActive();
    const models: GatewayModel[] = [];

    for (const provider of providers) {
      if (filters.provider && provider.name !== filters.provider) continue;

      const providerModels = await this.repository.findModelsByProvider(provider.id);
      const circuit = await this.circuitBreaker.getState(provider.id);

      for (const model of providerModels) {
        if (filters.tier && model.tier !== filters.tier) continue;
        if (filters.isActive === true && !model.isActive) continue;
        if (filters.supportsTools !== undefined && model.supportsTools !== filters.supportsTools) continue;
        if (filters.supportsVision !== undefined && model.supportsVision !== filters.supportsVision) continue;

        models.push({
          id: model.modelId,
          provider: provider.name,
          providerName: provider.displayName,
          tier: model.tier,
          maxTokens: model.maxTokens,
          supportsTools: model.supportsTools,
          supportsVision: model.supportsVision,
          isActive: model.isActive,
          circuitState: circuit.state,
          priority: provider.priority,
        });
      }
    }

    return models;
  }

  /**
   * Health summary for all providers and their circuit breakers.
   */
  async health(): Promise<{ providers: ProviderHealth[]; summary: { totalProviders: number; healthyProviders: number; degradedProviders: number; offlineProviders: number } }> {
    const providers = await this.repository.findAll();
    const healthList: ProviderHealth[] = [];

    for (const provider of providers) {
      const circuit = await this.circuitBreaker.getState(provider.id);
      const models = await this.repository.findModelsByProvider(provider.id);

      healthList.push({
        id: provider.name,
        name: provider.displayName,
        isActive: provider.isActive,
        priority: provider.priority,
        circuitBreaker: {
          state: circuit.state,
          failureCount: circuit.failureCount,
          successCount: circuit.successCount,
          lastFailureAt: circuit.lastFailureAt,
          nextAttemptAt: circuit.nextAttemptAt,
        },
        modelsCount: models.length,
        activeModelsCount: models.filter((m) => m.isActive).length,
      });
    }

    const healthy = healthList.filter((p) => p.circuitBreaker.state === "HEALTHY").length;
    const degraded = healthList.filter((p) => p.circuitBreaker.state === "HALF_OPEN").length;
    const offline = healthList.filter((p) => p.circuitBreaker.state === "OPEN").length;

    return {
      providers: healthList,
      summary: {
        totalProviders: healthList.length,
        healthyProviders: healthy,
        degradedProviders: degraded,
        offlineProviders: offline,
      },
    };
  }

  /**
   * Test a provider connection with a minimal prompt.
   */
  async testProvider(providerId: string): Promise<ProviderTestResult> {
    const provider = await this.repository.findById(providerId);
    if (!provider) throw new ProviderNotFoundError(providerId);

    const models = await this.repository.findModelsByProvider(providerId);
    const model = models.find((m) => m.isActive)?.modelId;
    if (!model) {
      throw new ValidationError(`Provider "${provider.name}" has no active model mapping`);
    }

    const apiKey = await this.cipher.decrypt(provider.apiKeyEncrypted, provider.apiKeyIv);
    const client = ProviderClientFactory.create(provider, apiKey);
    const result = await client.testConnection();

    return {
      provider: provider.name,
      model,
      success: result.success,
      latencyMs: result.latencyMs,
      output: result.output,
      error: result.error ?? null,
    };
  }

  /**
   * Test an unsaved provider configuration.
   * Creates a temporary provider from the DTO and tests connection.
   */
  async testUnsavedProvider(dto: CreateProviderDTO): Promise<ProviderTestResult> {
    const tempProvider = new Provider(
      "temp",
      dto.name,
      dto.displayName,
      dto.type,
      dto.baseUrl ?? null,
      true,
      dto.priority ?? 100,
      dto.config ?? {},
      new Date(),
      new Date(),
      "",
      ""
    );

    const defaultModel = this.getDefaultTestModel(dto.type);

    const client = ProviderClientFactory.create(tempProvider, dto.apiKey);
    const result = await client.testConnection();

    return {
      provider: dto.name,
      model: defaultModel,
      success: result.success,
      latencyMs: result.latencyMs,
      output: result.output,
      error: result.error ?? null,
    };
  }

  private getDefaultTestModel(type: CreateProviderDTO["type"]): string {
    switch (type) {
      case "OPENAI":
        return "gpt-4o-mini";
      case "ANTHROPIC":
        return "claude-3-5-haiku-20241022";
      case "GEMINI":
        return "gemini-2.0-flash";
      case "OLLAMA":
        return "llama3.2";
      case "CUSTOM_OPENAI":
        return "gpt-4o-mini";
      case "OPENCODE_V2":
        return OPENCODE_V2_DEFAULT_TEST_MODEL;
      default:
        return "unknown";
    }
  }
}