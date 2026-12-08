import { Elysia } from "elysia";
import { cors } from "@elysiajs/cors";
import { swagger } from "@elysiajs/swagger";
import type { PrismaClient } from "./generated/prisma/client";
import { resolvePrismaClient } from "./lib/prisma";
import { createRateLimiter } from "./lib/rate-limiter";
import type { RateLimitOptions, RateLimitWindow } from "./lib/rate-limiter";
import { successResponse } from "./lib/response";
import { GatewayConfigurationError } from "./domain/errors/GatewayConfigurationError";
import { ApiKeyEncryption } from "./infrastructure/encryption/ApiKeyEncryption";
import { PrismaProviderRepository } from "./infrastructure/repositories/PrismaProviderRepository";
import { CircuitBreakerService } from "./application/services/CircuitBreakerService";
import { ProviderRegistryService } from "./application/services/ProviderRegistryService";
import { ProxyService } from "./application/services/ProxyService";
import { GatewayController } from "./presentation/controllers/GatewayController";
import { ProviderController } from "./presentation/controllers/ProviderController";
import { createGatewayRoutes } from "./presentation/routes/gateway.routes";
import { createProviderRoutes } from "./presentation/routes/provider.routes";

export type { RateLimitOptions, RateLimitWindow };

/** Stable plugin name so multiple mounts do not collide. */
export const AI_GATEWAY_PLUGIN_NAME = "ai-gateway";

/** Options for `createAiGateway`. Secrets are required; everything else optional. */
export interface AiGatewayOptions {
  jwtSecret: string;
  encryptionKey: string;
  /** Preferred injection seam — a host or test supplies the client. */
  prisma?: PrismaClient;
  /** Used to build a client when `prisma` is absent. */
  databaseUrl?: string;
  pathPrefix?: { gateway?: string; adminProviders?: string };
  cors?: boolean;
  swagger?: boolean;
  rateLimit?: false | RateLimitOptions;
  health?: boolean;
}

/**
 * Pure composition root. Reads no environment, performs no module-scope I/O,
 * never listens. Validates required options at call time and throws a single
 * `GatewayConfigurationError` naming every unmet key.
 */
export function createAiGateway(options: AiGatewayOptions): Elysia {
  const missing: string[] = [];
  if (!options.jwtSecret) missing.push("jwtSecret");
  if (!options.encryptionKey) missing.push("encryptionKey");
  if (!options.prisma && !options.databaseUrl) missing.push("prisma|databaseUrl");
  if (missing.length > 0) throw new GatewayConfigurationError(missing);

  const prisma = resolvePrismaClient({
    prisma: options.prisma,
    databaseUrl: options.databaseUrl,
  });
  const cipher = new ApiKeyEncryption(options.encryptionKey);
  const repository = new PrismaProviderRepository(prisma);
  const circuitBreaker = new CircuitBreakerService(prisma);
  const registry = new ProviderRegistryService(repository, cipher);
  const proxy = new ProxyService(repository, circuitBreaker, cipher);
  const gatewayController = new GatewayController(proxy);
  const providerController = new ProviderController(registry, proxy);

  const gatewayPrefix = options.pathPrefix?.gateway ?? "/gateway";
  const adminPrefix = options.pathPrefix?.adminProviders ?? "/admin/providers";

  const app = new Elysia({ name: AI_GATEWAY_PLUGIN_NAME });

  // Mount order: optional CORS → optional Swagger → health probes →
  // optional rate limiter → admin provider routes → gateway routes.
  if (options.cors !== false) app.use(cors());

  if (options.swagger !== false) {
    app.use(
      swagger({
        path: "/docs",
        documentation: {
          info: {
            title: "Lankah AI Gateway",
            description:
              "Unified AI provider access with fallback, circuit breaker, and encrypted key storage",
            version: "1.0.0",
          },
          components: {
            securitySchemes: {
              JwtAuth: {
                type: "http",
                scheme: "bearer",
                bearerFormat: "JWT",
              },
            },
          },
        },
      }),
    );
  }

  if (options.health !== false) {
    app
      .get("/health", () => {
        return successResponse("AI Gateway operational", {
          status: "ok",
          version: "1.0.0",
        });
      }, {
        detail: {
          tags: ["Health"],
          summary: "Health check endpoint",
        },
      })
      .get("/ping", () => {
        return successResponse("pong");
      }, {
        detail: {
          tags: ["Health"],
          summary: "Ping endpoint",
        },
      });
  }

  if (options.rateLimit !== false) {
    app.use(createRateLimiter(options.rateLimit ?? {}));
  }

  app
    .use(
      createProviderRoutes({
        controller: providerController,
        jwtSecret: options.jwtSecret,
        prefix: adminPrefix,
      }),
    )
    .use(
      createGatewayRoutes({
        controller: gatewayController,
        jwtSecret: options.jwtSecret,
        prefix: gatewayPrefix,
      }),
    );

  return app;
}

// Barrel re-exports (unchanged from the source feature barrel).
export * from "./presentation/routes/provider.routes";
export * from "./presentation/routes/gateway.routes";
export * from "./domain/entities/Provider";
export * from "./domain/entities/ProviderModel";
export * from "./domain/entities/CircuitBreaker";
export * from "./domain/types/provider.types";
export * from "./domain/types/model.types";
export * from "./domain/types/circuit-breaker.types";
export * from "./domain/types/gateway.types";
