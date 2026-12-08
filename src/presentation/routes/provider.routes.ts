import { Elysia, t } from "elysia";
import type { AnyElysia } from "elysia";
import { jwt } from "@elysiajs/jwt";
import { ProviderController } from "../controllers/ProviderController";
import {
  CreateProviderDTO,
  UpdateProviderDTO,
  CreateModelDTO,
  UpdateModelDTO,
} from "../../types/ai-gateway";

/** Collaborators required to mount the admin provider routes. */
export interface CreateProviderRoutesOptions {
  controller: ProviderController;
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
 * Verify the Bearer JWT and require the ADMIN role.
 * Returns the verified payload or null.
 */
async function requireAdmin(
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

  if (payload.role !== "ADMIN" && payload.role !== "OWNER") {
    set.status = 403;
    return { success: false, message: "Forbidden: ADMIN role required" };
  }

  return null;
}

/**
 * Build the `/admin/providers` route group: JWT + ADMIN/OWNER guarded CRUD,
 * connection tests, model mappings and sync. Paths, `t` schemas, `detail`
 * blocks and handler behaviour are unchanged from the source gateway.
 */
export function createProviderRoutes(
  options: CreateProviderRoutesOptions,
): AnyElysia {
  const { controller, jwtSecret, prefix = "/admin/providers" } = options;

  return new Elysia({ name: "ai-gateway-provider-routes", prefix })
    .use(
      jwt({
        name: "jwt",
        secret: jwtSecret,
      }),
    )
    .get("/", async ({ jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.listProviders();
    }, {
      detail: {
        tags: ["Admin Providers"],
        summary: "List all AI providers",
        security: [{ JwtAuth: [] }],
      },
    })
    .post("/", async ({ body, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.createProvider(body as CreateProviderDTO);
    }, {
      body: CreateProviderDTO,
      detail: {
        tags: ["Admin Providers"],
        summary: "Create a new AI provider",
        security: [{ JwtAuth: [] }],
      },
    })
    .get("/:id", async ({ params, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.getProvider(params.id);
    }, {
      params: t.Object({ id: t.String() }),
      detail: {
        tags: ["Admin Providers"],
        summary: "Get a single AI provider",
        security: [{ JwtAuth: [] }],
      },
    })
    .patch("/:id", async ({ params, body, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.updateProvider(params.id, body as UpdateProviderDTO);
    }, {
      params: t.Object({ id: t.String() }),
      body: UpdateProviderDTO,
      detail: {
        tags: ["Admin Providers"],
        summary: "Update an AI provider",
        security: [{ JwtAuth: [] }],
      },
    })
    .delete("/:id", async ({ params, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.deleteProvider(params.id);
    }, {
      params: t.Object({ id: t.String() }),
      detail: {
        tags: ["Admin Providers"],
        summary: "Delete an AI provider",
        security: [{ JwtAuth: [] }],
      },
    })
    .post("/test", async ({ body, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.testUnsavedProvider(body as CreateProviderDTO);
    }, {
      body: CreateProviderDTO,
      detail: {
        tags: ["Admin Providers"],
        summary: "Test an unsaved AI provider configuration",
        security: [{ JwtAuth: [] }],
      },
    })
    .post("/:id/test", async ({ params, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.testProvider(params.id);
    }, {
      params: t.Object({ id: t.String() }),
      detail: {
        tags: ["Admin Providers"],
        summary: "Test an AI provider connection",
        security: [{ JwtAuth: [] }],
      },
    })
    .get("/:id/models", async ({ params, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.listModels(params.id);
    }, {
      params: t.Object({ id: t.String() }),
      detail: {
        tags: ["Admin Providers"],
        summary: "List model mappings for a provider",
        security: [{ JwtAuth: [] }],
      },
    })
    .post("/:id/models", async ({ params, body, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.addModel(params.id, body as CreateModelDTO);
    }, {
      params: t.Object({ id: t.String() }),
      body: CreateModelDTO,
      detail: {
        tags: ["Admin Providers"],
        summary: "Add a model mapping to a provider",
        security: [{ JwtAuth: [] }],
      },
    })
    .patch("/:id/models/:modelId", async ({ params, body, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.updateModel(params.id, params.modelId, body as UpdateModelDTO);
    }, {
      params: t.Object({ id: t.String(), modelId: t.String() }),
      body: UpdateModelDTO,
      detail: {
        tags: ["Admin Providers"],
        summary: "Update a model mapping",
        security: [{ JwtAuth: [] }],
      },
    })
    .delete("/:id/models/:modelId", async ({ params, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.removeModel(params.id, params.modelId);
    }, {
      params: t.Object({ id: t.String(), modelId: t.String() }),
      detail: {
        tags: ["Admin Providers"],
        summary: "Remove a model mapping",
        security: [{ JwtAuth: [] }],
      },
    })
    .post("/:id/sync-models", async ({ params, jwt: jwtPlugin, set, headers }) => {
      const denied = await requireAdmin(jwtPlugin, headers, set);
      if (denied) return denied;
      return controller.syncModels(params.id);
    }, {
      params: t.Object({ id: t.String() }),
      detail: {
        tags: ["Admin Providers"],
        summary: "Sync models from provider API (discover and upsert)",
        security: [{ JwtAuth: [] }],
      },
    });
}
