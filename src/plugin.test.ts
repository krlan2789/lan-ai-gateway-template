/**
 * Plugin smoke suite — `createAiGateway` composition, auth guards, toggles
 * and the aggregated configuration error.
 *
 * Uses `app.handle(new Request(...))` only: no listener, no database, no
 * network. The Prisma client is a fake with `vi.fn()` delegates.
 */

import { describe, it, expect, vi } from "bun:test";
import { createAiGateway, AI_GATEWAY_PLUGIN_NAME } from "./plugin";
import { GatewayConfigurationError } from "./domain/errors/GatewayConfigurationError";

const JWT_SECRET = "test-jwt-secret-at-least-32-characters-long";
const ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

/** Response envelope shape as emitted by `src/lib/response.ts`. */
interface EnvelopeBody {
  success: boolean;
  message: string;
  data?: unknown;
  errors?: { code?: string };
}

/** Fake Prisma client exposing only the three delegates the gateway uses. */
function createFakePrisma(): Record<string, unknown> {
  return {
    aiProvider: {
      findMany: vi.fn(async () => []),
      findUnique: vi.fn(async () => null),
    },
    aiProviderModel: {
      findMany: vi.fn(async () => []),
      findUnique: vi.fn(async () => null),
    },
    circuitBreaker: {
      findUnique: vi.fn(async () => null),
      create: vi.fn(async () => ({})),
      update: vi.fn(async () => ({})),
    },
  };
}

function createTestApp(overrides: Record<string, unknown> = {}) {
  return createAiGateway({
    jwtSecret: JWT_SECRET,
    encryptionKey: ENCRYPTION_KEY,
    prisma: createFakePrisma() as never,
    ...overrides,
  } as never);
}

/** Sign a HS256 JWT with Web Crypto (the package never mints tokens). */
async function signToken(
  payload: Record<string, unknown>,
  secret: string = JWT_SECRET,
): Promise<string> {
  const encoder = new TextEncoder();
  const header = Buffer.from(
    encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })),
  ).toString("base64url");
  const body = Buffer.from(
    encoder.encode(JSON.stringify(payload)),
  ).toString("base64url");
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${header}.${body}`),
  );
  return `${header}.${body}.${Buffer.from(signature).toString("base64url")}`;
}

function bearer(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

const CHAT_BODY = { messages: [{ role: "user", content: "Hi" }] };

describe("createAiGateway", () => {
  it("returns an Elysia instance with no server started and a stable name", () => {
    const app = createTestApp();

    expect(app.server == null).toBe(true);
    expect(app.config.name).toBe(AI_GATEWAY_PLUGIN_NAME);
    expect(AI_GATEWAY_PLUGIN_NAME).toBe("ai-gateway");
  });

  it("GET /health returns 200 with the operational envelope", async () => {
    const app = createTestApp();

    const res = await app.handle(new Request("http://localhost/health"));
    const body = (await res.json()) as EnvelopeBody;

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toBe("AI Gateway operational");
    expect(body.data).toMatchObject({ status: "ok" });
  });

  it("GET /ping returns 200 pong", async () => {
    const app = createTestApp();

    const res = await app.handle(new Request("http://localhost/ping"));
    const body = (await res.json()) as EnvelopeBody;

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toBe("pong");
  });

  it("POST /gateway/chat without a token returns 401", async () => {
    const app = createTestApp();

    const res = await app.handle(
      new Request("http://localhost/gateway/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(CHAT_BODY),
      }),
    );
    const body = (await res.json()) as EnvelopeBody;

    expect(res.status).toBe(401);
    expect(body.success).toBe(false);
  });

  it("POST /gateway/chat with a valid USER JWT passes auth and yields PROVIDER_UNAVAILABLE with no providers", async () => {
    const app = createTestApp();
    const token = await signToken({ id: "user-1", role: "USER" });

    const res = await app.handle(
      new Request("http://localhost/gateway/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...bearer(token) },
        body: JSON.stringify(CHAT_BODY),
      }),
    );
    const body = (await res.json()) as EnvelopeBody;

    // Not 401: the token is valid. Domain errors keep the envelope contract
    // (GAP-01: HTTP status is not rewritten for domain errors).
    expect(res.status).not.toBe(401);
    expect(body.success).toBe(false);
    expect(body.errors?.code).toBe("PROVIDER_UNAVAILABLE");
  });

  it("GET /admin/providers with a USER role returns 403", async () => {
    const app = createTestApp();
    const token = await signToken({ id: "user-1", role: "USER" });

    const res = await app.handle(
      new Request("http://localhost/admin/providers", { headers: bearer(token) }),
    );
    const body = (await res.json()) as EnvelopeBody;

    expect(res.status).toBe(403);
    expect(body.success).toBe(false);
  });

  it("GET /admin/providers with an ADMIN role returns 200 and an empty list", async () => {
    const app = createTestApp();
    const token = await signToken({ id: "admin-1", role: "ADMIN" });

    const res = await app.handle(
      new Request("http://localhost/admin/providers", { headers: bearer(token) }),
    );
    const body = (await res.json()) as EnvelopeBody;

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.data).toEqual([]);
  });

  it("supports two plugin instances in one process with a stable name", () => {
    const first = createTestApp();
    const second = createTestApp();

    expect(first.config.name).toBe(AI_GATEWAY_PLUGIN_NAME);
    expect(second.config.name).toBe(AI_GATEWAY_PLUGIN_NAME);
    expect(first).not.toBe(second);
  });

  it("createAiGateway({} as never) throws one GatewayConfigurationError naming all three requirements", () => {
    let caught: unknown;
    try {
      createAiGateway({} as never);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(GatewayConfigurationError);
    const error = caught as GatewayConfigurationError;
    expect(error.code).toBe("CONFIGURATION_ERROR");
    expect(error.statusCode).toBe(500);
    expect(error.message).toContain("jwtSecret");
    expect(error.message).toContain("encryptionKey");
    expect(error.message).toContain("prisma|databaseUrl");
  });

  it("custom pathPrefix serves /ai/gateway/* and not /gateway/*", async () => {
    const app = createTestApp({ pathPrefix: { gateway: "/ai/gateway" } });
    const token = await signToken({ id: "user-1", role: "USER" });

    const overridden = await app.handle(
      new Request("http://localhost/ai/gateway/models", { headers: bearer(token) }),
    );
    const original = await app.handle(
      new Request("http://localhost/gateway/models", { headers: bearer(token) }),
    );

    expect(overridden.status).toBe(200);
    expect(original.status).toBe(404);
  });

  it("health: false removes /health and /ping", async () => {
    const app = createTestApp({ health: false });

    const health = await app.handle(new Request("http://localhost/health"));
    const ping = await app.handle(new Request("http://localhost/ping"));

    expect(health.status).toBe(404);
    expect(ping.status).toBe(404);
  });

  it("rateLimit: false lets a chat burst through without 429 (while the default limiter returns 429)", async () => {
    const token = await signToken({ id: "user-1", role: "USER" });
    const sendChat = async (app: ReturnType<typeof createTestApp>): Promise<number> => {
      const res = await app.handle(
        new Request("http://localhost/gateway/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...bearer(token) },
          body: JSON.stringify(CHAT_BODY),
        }),
      );
      return res.status;
    };

    // Chat limit is 60/min; 61 requests must stay below 429 when disabled.
    const disabled = createTestApp({ rateLimit: false });
    const disabledStatuses: number[] = [];
    for (let i = 0; i < 61; i++) disabledStatuses.push(await sendChat(disabled));
    expect(disabledStatuses.filter((status) => status === 429)).toHaveLength(0);

    // The same burst against the default limiter must trip 429.
    const enabled = createTestApp();
    const enabledStatuses: number[] = [];
    for (let i = 0; i < 61; i++) enabledStatuses.push(await sendChat(enabled));
    expect(enabledStatuses.filter((status) => status === 429).length).toBeGreaterThan(0);
  });
});
