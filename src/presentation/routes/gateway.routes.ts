import { Elysia, t } from "elysia";
import type { AnyElysia } from "elysia";
import { jwt } from "@elysiajs/jwt";
import { GatewayController } from "../controllers/GatewayController";
import { GatewayChatRequest } from "../../types/ai-gateway";

/** Collaborators required to mount the gateway routes. */
export interface CreateGatewayRoutesOptions {
  controller: GatewayController;
  jwtSecret: string;
  prefix?: string;
}

/** Minimal structural view of the Elysia JWT plugin used by the guards. */
interface JwtVerifier {
  verify(token: string): Promise<Record<string, unknown> | false | null | undefined>;
}

/** Minimal structural view of the Elysia response setter used by the guards. */
interface AuthSet {
  status?: number | string;
}

/**
 * Verify the Bearer JWT. Returns the verified payload or an error response.
 */
async function requireAuth(
  jwtPlugin: JwtVerifier,
  headers: Record<string, string | undefined>,
  set: AuthSet,
): Promise<{ success: false; message: string } | null> {
  const authHeader = headers["authorization"];
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;

  if (!token) {
    set.status = 401;
    return { success: false, message: "Unauthorized: Missing token" };
  }

  const payload = await jwtPlugin.verify(token);
  if (!payload) {
    set.status = 401;
    return { success: false, message: "Unauthorized: Invalid token" };
  }

  return null;
}

/**
 * Build the `/gateway` route group: JWT-guarded chat/models plus the
 * unguarded per-provider health snapshot. Paths, `t` schemas, `detail` blocks
 * and handler behaviour are unchanged from the source gateway.
 */
export function createGatewayRoutes(
  options: CreateGatewayRoutesOptions,
): AnyElysia {
  const { controller, jwtSecret, prefix = "/gateway" } = options;

  return new Elysia({ name: "ai-gateway-gateway-routes", prefix })
    .use(
      jwt({
        name: "jwt",
        secret: jwtSecret,
      }),
    )
    .post("/chat", async ({ body, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAuth(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.chat(body as GatewayChatRequest, set);
    }, {
      body: GatewayChatRequest,
      detail: {
        tags: ["Gateway"],
        summary: "Unified chat completion with automatic fallback",
        security: [{ JwtAuth: [] }],
      },
    })
    .get("/models", async ({ query, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAuth(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.models({
        provider: query.provider,
        tier: query.tier,
        isActive: query.isActive,
        supportsTools: query.supportsTools,
        supportsVision: query.supportsVision,
      });
    }, {
      query: t.Optional(t.Object({
        provider: t.Optional(t.String()),
        tier: t.Optional(t.Union([
          t.Literal("FAST"),
          t.Literal("BALANCED"),
          t.Literal("POWERFUL"),
          t.Literal("REASONING"),
        ])),
        isActive: t.Optional(t.Boolean()),
        supportsTools: t.Optional(t.Boolean()),
        supportsVision: t.Optional(t.Boolean()),
      })),
      detail: {
        tags: ["Gateway"],
        summary: "List available AI models with providers and tiers",
        security: [{ JwtAuth: [] }],
      },
    })
    .get("/health", async () => {
      return controller.health();
    }, {
      detail: {
        tags: ["Gateway"],
        summary: "Get health status of all AI providers",
      },
    });
}
