/**
 * OpenCodeV2Client unit tests — identity, default base URL, test connection,
 * model discovery verb, and the shared OpenAIClient GET-discovery regression.
 *
 * Uses a mocked global fetch (no real network), following the RoutingService
 * test conventions: replace `globalThis.fetch`, record (url, init), restore in
 * `afterEach`.
 */

import { describe, it, expect, afterEach } from "bun:test";
import { OpenCodeV2Client, OPENCODE_V2_DEFAULT_TEST_MODEL } from "./OpenCodeV2Client";
import { OpenAIClient } from "./OpenAIClient";
import { PROVIDER_TYPES, OPENCODE_V2_DEFAULT_BASE_URL } from "../../domain/types/provider.types";

interface RecordedCall {
  url: string;
  init: RequestInit | undefined;
}

let recorded: RecordedCall[] = [];
const originalFetch = globalThis.fetch;

function mockFetch(handler: (url: string, init: RequestInit | undefined) => Response | Promise<Response>): void {
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    recorded.push({ url: String(input), init });
    return handler(String(input), init);
  }) as unknown as typeof fetch;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  globalThis.fetch = originalFetch;
  recorded = [];
});

describe("OpenCodeV2Client", () => {
  it("should expose providerType OPENCODE_V2", () => {
    const client = new OpenCodeV2Client("sk-test");

    expect(client.providerType).toBe("OPENCODE_V2");
  });

  it("should export deepseek-v4.1-flash as the default test model", () => {
    expect(OPENCODE_V2_DEFAULT_TEST_MODEL).toBe("deepseek-v4.1-flash");
  });

  it("should be registered in the gateway PROVIDER_TYPES runtime whitelist", () => {
    // TypeScript cannot protect this runtime array — `validateProvider()` rejects
    // any type missing from it with `Invalid provider type`.
    expect(PROVIDER_TYPES).toContain("OPENCODE_V2");
    expect(PROVIDER_TYPES.length).toBeGreaterThanOrEqual(6);
  });

  it("should default the base URL to https://opencode.ai/inference/v1 when none is passed", async () => {
    mockFetch(() =>
      jsonResponse({ object: "list", data: [{ id: "deepseek-v4.1-flash", object: "model", created: 0, owned_by: "opencode" }] })
    );

    const client = new OpenCodeV2Client("sk-test");
    await client.discoverModels();

    expect(OPENCODE_V2_DEFAULT_BASE_URL).toBe("https://opencode.ai/inference/v1");
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.url).toBe(`${OPENCODE_V2_DEFAULT_BASE_URL}/models`);
    expect(recorded[0]?.url).toBe("https://opencode.ai/inference/v1/models");
  });

  it("should POST a canonical OpenAI body from chat() with no optional keys when undefined", async () => {
    mockFetch(() =>
      jsonResponse({
        id: "chatcmpl-oc-chat",
        // no `object` on purpose — the client must fall back to "chat.completion"
        created: 1720000000,
        model: "deepseek-v4.1-flash",
        choices: [{ index: 0, message: { role: "assistant", content: "Hi" }, finish_reason: "stop" }],
        // no `usage` on purpose — the client must fall back to zeros
      })
    );

    const client = new OpenCodeV2Client("sk-test");
    const response = await client.chat({
      model: "deepseek-v4.1-flash",
      messages: [{ role: "user", content: "Say hello" }],
    });

    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.url).toBe("https://opencode.ai/inference/v1/chat/completions");
    expect(recorded[0]?.init?.method).toBe("POST");
    const headers = recorded[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test");

    const body = JSON.parse(String(recorded[0]?.init?.body)) as Record<string, unknown>;
    expect(body.model).toBe("deepseek-v4.1-flash");
    expect(body.messages).toEqual([{ role: "user", content: "Say hello" }]);
    expect(body.stream).toBe(false);
    expect(Object.keys(body)).not.toContain("max_tokens");
    expect(Object.keys(body)).not.toContain("temperature");
    expect(Object.keys(body)).not.toContain("tools");

    expect(response.id).toBe("chatcmpl-oc-chat");
    expect(response.object).toBe("chat.completion");
    expect(response.model).toBe("deepseek-v4.1-flash");
    expect(response.choices[0]?.message.content).toBe("Hi");
    expect(response.usage).toEqual({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 });
  });

  it("should POST to /chat/completions with bearer auth and the OpenCode test model on testConnection", async () => {
    mockFetch(() =>
      jsonResponse({
        id: "chatcmpl-oc-1",
        object: "chat.completion",
        created: 1720000000,
        model: OPENCODE_V2_DEFAULT_TEST_MODEL,
        choices: [{ index: 0, message: { role: "assistant", content: "Hello from OpenCode." }, finish_reason: "stop" }],
        usage: { prompt_tokens: 5, completion_tokens: 4, total_tokens: 9 },
      })
    );

    const client = new OpenCodeV2Client("sk-test");
    const result = await client.testConnection();

    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.url).toBe("https://opencode.ai/inference/v1/chat/completions");
    expect(recorded[0]?.init?.method).toBe("POST");
    const headers = recorded[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk-test");

    const body = JSON.parse(String(recorded[0]?.init?.body)) as Record<string, unknown>;
    expect(body.model).toBe("deepseek-v4.1-flash");
    expect(body.model).toBe(OPENCODE_V2_DEFAULT_TEST_MODEL);
    expect(Array.isArray(body.messages)).toBe(true);
    expect((body.messages as unknown[]).length).toBe(1);
    expect(body.max_tokens).toBe(16);
    expect(body.stream).toBe(false);

    expect(result.success).toBe(true);
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(result.output).toBe("Hello from OpenCode.");
    expect(result.error).toBeUndefined();
  });

  it("should return success false with an error when the upstream responds non-OK", async () => {
    mockFetch(() => new Response("denied", { status: 401 }));

    const client = new OpenCodeV2Client("sk-test");
    const result = await client.testConnection();

    expect(result.success).toBe(false);
    expect(result.output).toBe("");
    expect(result.error).toContain("Upstream provider error (401)");
  });

  it("should return success false with an error when fetch rejects", async () => {
    mockFetch(() => {
      throw new Error("network down");
    });

    const client = new OpenCodeV2Client("sk-test");
    const result = await client.testConnection();

    expect(result.success).toBe(false);
    expect(result.output).toBe("");
    expect(result.error).toContain("network down");
  });

  it("should issue GET {baseUrl}/models with no body and map data[].id to modelId", async () => {
    mockFetch(() =>
      jsonResponse({
        object: "list",
        data: [
          { id: "deepseek-v4.1-flash", object: "model", created: 0, owned_by: "opencode" },
          { id: "gpt-5.6-luna", object: "model", created: 0, owned_by: "opencode" },
        ],
      })
    );

    const client = new OpenCodeV2Client("sk-test");
    const models = await client.discoverModels();

    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.url).toBe("https://opencode.ai/inference/v1/models");
    expect(recorded[0]?.init?.method).toBe("GET");
    expect(recorded[0]?.init?.body).toBeUndefined();
    expect(recorded[0]?.init?.body).not.toBe("{}");

    expect(models).toEqual([
      { modelId: "deepseek-v4.1-flash", maxTokens: undefined, supportsTools: undefined, supportsVision: undefined },
      { modelId: "gpt-5.6-luna", maxTokens: undefined, supportsTools: undefined, supportsVision: undefined },
    ]);
    expect(models.every((m) => m.modelId !== undefined)).toBe(true);
  });

  it("should use an explicit base URL verbatim, with no client-side trailing-slash normalization", async () => {
    mockFetch(() => jsonResponse({ object: "list", data: [{ id: "model-a", object: "model", created: 0, owned_by: "x" }] }));

    // The Provider entity strips a trailing slash before the client is built
    // (`effectiveBaseUrl`); the client itself must not add or remove any.
    const client = new OpenCodeV2Client("sk-test", "https://custom.example.test/v1/");
    await client.discoverModels();

    expect(recorded[0]?.url).toBe("https://custom.example.test/v1//models");

    const plain = new OpenCodeV2Client("sk-test", "https://custom.example.test/v1");
    await plain.discoverModels();

    expect(recorded[1]?.url).toBe("https://custom.example.test/v1/models");
  });
});

describe("OpenAIClient.discoverModels shared verb fix", () => {
  it("should issue GET {baseUrl}/models (never POST) and map data[].id", async () => {
    mockFetch(() =>
      jsonResponse({ object: "list", data: [{ id: "gpt-4o-mini", object: "model", created: 0, owned_by: "openai" }] })
    );

    const client = new OpenAIClient("sk-test", "https://api.openai.com/v1");
    const models = await client.discoverModels();

    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.url).toBe("https://api.openai.com/v1/models");
    expect(recorded[0]?.init?.method).toBe("GET");
    expect(recorded[0]?.init?.body).toBeUndefined();
    expect(recorded.some((call) => call.init?.method === "POST")).toBe(false);
    expect(models).toEqual([
      { modelId: "gpt-4o-mini", maxTokens: undefined, supportsTools: undefined, supportsVision: undefined },
    ]);
  });
});
