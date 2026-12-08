import type { IProviderRepository } from "../../domain/interfaces/IProviderRepository";
import type { ICircuitBreaker } from "../../domain/interfaces/ICircuitBreaker";
import type { IProviderClient } from "../../domain/interfaces/IProviderClient";
import { ProviderClientFactory } from "../../infrastructure/clients/ProviderClientFactory";
import type { IApiKeyCipher } from "../../domain/interfaces/IApiKeyCipher";
import type {
  ChatCompletionRequest,
  ChatCompletionResponse,
  GatewayChatResult,
  RoutingMetadata,
  ModelTier,
} from "../../types/ai-gateway";
import { ProviderUnavailableError } from "../../domain/errors/ProviderUnavailableError";
import { ModelNotFoundError } from "../../domain/errors/ModelNotFoundError";
import { EncryptionError } from "../../domain/errors/EncryptionError";
import type { Provider } from "../../domain/entities/Provider";

interface Candidate {
  provider: Provider;
  modelId: string;
  tier: ModelTier;
}

/**
 * RoutingService — selects the best provider for a chat request and
 * automatically falls back through remaining candidates on failure.
 *
 * Selection rules:
 *   - A specific `model` overrides tier-based routing.
 *   - Candidates are ordered by provider priority (lower = higher priority).
 *   - Providers with an OPEN circuit breaker are skipped.
 *   - Fallback only happens between models of the same tier (tier equivalence).
 */
export class RoutingService {
  constructor(
    private repository: IProviderRepository,
    private circuitBreaker: ICircuitBreaker,
    private readonly cipher: IApiKeyCipher,
  ) {}

  async route(request: ChatCompletionRequest, tier: ModelTier): Promise<GatewayChatResult> {
    const candidates = await this.resolveCandidates(request.model, tier);
    if (candidates.length === 0) {
      if (request.model) throw new ModelNotFoundError(request.model);
      throw new ProviderUnavailableError(`No healthy providers available for tier "${tier}"`);
    }

    const started = Date.now();
    let lastError: Error | null = null;
    let attempts = 0;

    for (const candidate of candidates) {
      attempts++;

      // Skip providers whose circuit breaker is open.
      if (!(await this.circuitBreaker.canAttempt(candidate.provider.id))) {
        continue;
      }

      try {
        const client = await this.buildClient(candidate.provider);
        const completion = await client.chat({
          ...request,
          model: candidate.modelId,
        });

        await this.circuitBreaker.recordSuccess(candidate.provider.id);

        const metadata: RoutingMetadata = {
          provider: candidate.provider.name,
          providerName: candidate.provider.displayName,
          model: candidate.modelId,
          tier: candidate.tier,
          fallbackUsed: attempts > 1,
          latencyMs: Date.now() - started,
          attempts,
        };

        return { completion, metadata };
      } catch (error) {
        lastError = error as Error;
        await this.circuitBreaker.recordFailure(candidate.provider.id);
      }
    }

    throw new ProviderUnavailableError(
      `All providers failed for tier "${tier}"${lastError ? `: ${lastError.message}` : ""}`
    );
  }

  /**
   * Resolve the ordered list of routing candidates.
   */
  private async resolveCandidates(modelId: string | undefined, tier: ModelTier): Promise<Candidate[]> {
    if (modelId) {
      // Specific model requested — find the provider(s) exposing it.
      const providers = await this.repository.findActive();
      const candidates: Candidate[] = [];
      for (const provider of providers) {
        const model = await this.repository.findModelByProviderAndId(provider.id, modelId);
        if (model && model.isActive) {
          candidates.push({ provider, modelId: model.modelId, tier: model.tier });
        }
      }
      return candidates.sort((a, b) => a.provider.priority - b.provider.priority);
    }

    // Tier-based routing — all active models of the requested tier.
    const mappings = await this.repository.findActiveModelsByTier(tier);
    return mappings
      .map(({ provider, model }) => ({ provider, modelId: model.modelId, tier: model.tier }))
      .sort((a, b) => a.provider.priority - b.provider.priority);
  }

  /**
   * Decrypt the provider API key and build the appropriate client.
   */
  private async buildClient(provider: Provider): Promise<IProviderClient> {
    const apiKey = await this.cipher.decrypt(provider.apiKeyEncrypted, provider.apiKeyIv);
    if (!apiKey) {
      throw new EncryptionError(`Provider "${provider.name}" has an empty API key`);
    }
    return ProviderClientFactory.create(provider, apiKey);
  }
}