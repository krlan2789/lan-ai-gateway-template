/**
 * RoutingService unit tests — priority ordering, fallback, circuit breaker skip.
 *
 * Uses a mocked repository/circuit breaker, an explicitly keyed cipher and a
 * mocked global fetch so the full path (encryption → client → HTTP) is
 * exercised without real providers, a database or the network.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { RoutingService } from "./RoutingService";
import { Provider } from "../../domain/entities/Provider";
import { ProviderModel } from "../../domain/entities/ProviderModel";
import { ApiKeyEncryption } from "../../infrastructure/encryption/ApiKeyEncryption";
import { ModelNotFoundError } from "../../domain/errors/ModelNotFoundError";
import { ProviderUnavailableError } from "../../domain/errors/ProviderUnavailableError";
import type { IProviderRepository } from "../../domain/interfaces/IProviderRepository";
import type { ICircuitBreaker } from "../../domain/interfaces/ICircuitBreaker";
import type { CircuitBreakerState } from "../../domain/types/circuit-breaker.types";
import { DEFAULT_CIRCUIT_CONFIG } from "../../domain/types/circuit-breaker.types";

/** Deterministic 32-byte base64 key for the suite-level cipher. */
const CIPHER_KEY = Buffer.alloc(32, 7).toString("base64");
const cipher = new ApiKeyEncryption(CIPHER_KEY);

const HEALTHY_STATE: CircuitBreakerState = {
  state: "HEALTHY",
  failureCount: 0,
  successCount: 0,
  lastFailureAt: null,
  lastSuccessAt: null,
  nextAttemptAt: null,
  config: DEFAULT_CIRCUIT_CONFIG,
};

async function makeProvider(name: string, priority: number): Promise<Provider> {
  const { ciphertext, iv } = await cipher.encrypt("sk-test-key");
  return new Provider(
    `provider_${name}`,
    name,
    name.toUpperCase(),
    "OPENAI",
    "https://api.openai.com/v1",
    true,
    priority,
    {},
    new Date(),
    new Date(),
    ciphertext,
    iv
  );
}

function makeModel(providerId: string, modelId: string): ProviderModel {
  return new ProviderModel(
    `model_${modelId}`,
    providerId,
    modelId,
    "BALANCED",
    4096,
    false,
    false,
    true,
    false,
    new Date(),
    new Date()
  );
}

function mockFetchSequence(responses: Array<{ ok: boolean; status: number; body: unknown }>) {
  let call = 0;
  globalThis.fetch = (async () => {
    const r = responses[Math.min(call, responses.length - 1)]!;
    call++;
    return new Response(JSON.stringify(r.body), { status: r.status, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
}

describe("RoutingService", () => {
  let repository: IProviderRepository;
  let circuitBreaker: ICircuitBreaker;
  let routing: RoutingService;

  beforeEach(() => {
    repository = {
      findActive: async () => [],
      findActiveModelsByTier: async () => [],
      findModelByProviderAndId: async () => null,
    } as unknown as IProviderRepository;

    circuitBreaker = {
      canAttempt: async () => true,
      recordSuccess: async () => {},
      recordFailure: async () => {},
      getState: async () => HEALTHY_STATE,
    } as unknown as ICircuitBreaker;

    routing = new RoutingService(repository, circuitBreaker, cipher);
  });

  afterEach(() => {
    // @ts-expect-error restore original fetch
    delete globalThis.fetch;
  });

  it("should route to the highest-priority provider on success", async () => {
    const primary = await makeProvider("primary", 10);
    const secondary = await makeProvider("secondary", 20);

    repository.findActiveModelsByTier = async () => [
      { provider: primary, model: makeModel(primary.id, "gpt-4o-mini") },
      { provider: secondary, model: makeModel(secondary.id, "gpt-4o-mini") },
    ];

    mockFetchSequence([
      {
        ok: true,
        status: 200,
        body: {
          id: "chatcmpl-1",
          object: "chat.completion",
          created: 1720000000,
          model: "gpt-4o-mini",
          choices: [{ index: 0, message: { role: "assistant", content: "Hello" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
        },
      },
    ]);

    const result = await routing.route(
      { model: "", messages: [{ role: "user", content: "Hi" }] },
      "BALANCED"
    );

    expect(result.metadata.provider).toBe("primary");
    expect(result.metadata.fallbackUsed).toBe(false);
    expect(result.metadata.attempts).toBe(1);
    expect(result.completion.choices[0]!.message.content).toBe("Hello");
  });

  it("should fall back to the next provider when the primary fails", async () => {
    const primary = await makeProvider("primary", 10);
    const secondary = await makeProvider("secondary", 20);

    repository.findActiveModelsByTier = async () => [
      { provider: primary, model: makeModel(primary.id, "gpt-4o-mini") },
      { provider: secondary, model: makeModel(secondary.id, "gpt-4o-mini") },
    ];

    mockFetchSequence([
      { ok: false, status: 500, body: { error: "boom" } },
      {
        ok: true,
        status: 200,
        body: {
          id: "chatcmpl-2",
          object: "chat.completion",
          created: 1720000000,
          model: "gpt-4o-mini",
          choices: [{ index: 0, message: { role: "assistant", content: "Recovered" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
        },
      },
    ]);

    const result = await routing.route(
      { model: "", messages: [{ role: "user", content: "Hi" }] },
      "BALANCED"
    );

    expect(result.metadata.provider).toBe("secondary");
    expect(result.metadata.fallbackUsed).toBe(true);
    expect(result.metadata.attempts).toBe(2);
  });

  it("should skip providers with an OPEN circuit breaker", async () => {
    const primary = await makeProvider("primary", 10);
    const secondary = await makeProvider("secondary", 20);

    repository.findActiveModelsByTier = async () => [
      { provider: primary, model: makeModel(primary.id, "gpt-4o-mini") },
      { provider: secondary, model: makeModel(secondary.id, "gpt-4o-mini") },
    ];

    circuitBreaker.canAttempt = async (providerId: string) => providerId !== primary.id;

    mockFetchSequence([
      {
        ok: true,
        status: 200,
        body: {
          id: "chatcmpl-3",
          object: "chat.completion",
          created: 1720000000,
          model: "gpt-4o-mini",
          choices: [{ index: 0, message: { role: "assistant", content: "From secondary" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 },
        },
      },
    ]);

    const result = await routing.route(
      { model: "", messages: [{ role: "user", content: "Hi" }] },
      "BALANCED"
    );

    expect(result.metadata.provider).toBe("secondary");
    expect(result.metadata.attempts).toBe(2);
  });

  it("should throw ProviderUnavailableError when all providers fail", async () => {
    const primary = await makeProvider("primary", 10);

    repository.findActiveModelsByTier = async () => [
      { provider: primary, model: makeModel(primary.id, "gpt-4o-mini") },
    ];

    mockFetchSequence([{ ok: false, status: 500, body: { error: "boom" } }]);

    await expect(
      routing.route({ model: "", messages: [{ role: "user", content: "Hi" }] }, "BALANCED")
    ).rejects.toThrow(ProviderUnavailableError);
    await expect(
      routing.route({ model: "", messages: [{ role: "user", content: "Hi" }] }, "BALANCED")
    ).rejects.toThrow("All providers failed");
  });

  it("should throw ModelNotFoundError when the requested model does not exist", async () => {
    repository.findActive = async () => [await makeProvider("primary", 10)];
    repository.findModelByProviderAndId = async () => null;

    await expect(
      routing.route(
        { model: "gpt-nonexistent", messages: [{ role: "user", content: "Hi" }] },
        "BALANCED"
      )
    ).rejects.toThrow(ModelNotFoundError);
  });

  it("should throw ProviderUnavailableError when no candidate exists for the tier", async () => {
    repository.findActiveModelsByTier = async () => [];

    await expect(
      routing.route({ model: "", messages: [{ role: "user", content: "Hi" }] }, "BALANCED")
    ).rejects.toThrow(ProviderUnavailableError);
  });
});
