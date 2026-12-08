import { ProxyService } from "../../application/services/ProxyService";
import type { GatewayChatRequest, ModelTier } from "../../types/ai-gateway";
import { successResponse, errorResponse } from "../../lib/response";
import { GatewayError } from "../../domain/errors/GatewayError";

/**
 * GatewayController - thin presentation layer for public gateway endpoints.
 * Delegates to ProxyService and injects routing metadata headers.
 */
export class GatewayController {
  constructor(private proxy: ProxyService) {}

  /**
   * Route a chat completion request. Sets routing metadata headers on the
   * response: X-Provider, X-Model, X-Tier, X-Fallback, X-Latency-Ms.
   */
  async chat(request: GatewayChatRequest, set: { headers: Record<string, string | number> }) {
    try {
      const result = await this.proxy.chat(request);

      set.headers["X-Provider"] = result.metadata.provider;
      set.headers["X-Model"] = result.metadata.model;
      set.headers["X-Tier"] = result.metadata.tier;
      set.headers["X-Fallback"] = String(result.metadata.fallbackUsed);
      set.headers["X-Latency-Ms"] = String(result.metadata.latencyMs);

      return successResponse("Chat completion successful", {
        id: result.completion.id,
        object: result.completion.object,
        created: result.completion.created,
        model: result.completion.model,
        choices: result.completion.choices,
        usage: result.completion.usage,
        provider: result.metadata.provider,
        model_tier: result.metadata.tier,
        fallback_used: result.metadata.fallbackUsed,
        latency_ms: result.metadata.latencyMs,
      });
    } catch (e) {
      return this.handleError(e, "Chat completion failed");
    }
  }

  async models(query: {
    provider?: string;
    tier?: ModelTier;
    isActive?: boolean;
    supportsTools?: boolean;
    supportsVision?: boolean;
  }) {
    try {
      const data = await this.proxy.listModels(query);
      return successResponse("Models retrieved", data);
    } catch (e) {
      return this.handleError(e, "Failed to retrieve models");
    }
  }

  async health() {
    try {
      const data = await this.proxy.health();
      return successResponse("Gateway health retrieved", data);
    } catch (e) {
      return this.handleError(e, "Failed to retrieve gateway health");
    }
  }

  private handleError(e: unknown, fallback: string) {
    if (e instanceof GatewayError) {
      return errorResponse(e.message, { code: e.code });
    }
    return errorResponse(fallback, { code: "INTERNAL_ERROR" });
  }
}