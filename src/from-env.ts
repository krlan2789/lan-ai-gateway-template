import type { Elysia } from "elysia";
import { loadEnvConfig } from "./config/env";
import { createAiGateway } from "./plugin";
import type { AiGatewayOptions } from "./plugin";

/** Overrides for the non-secret options; secrets always come from env here. */
export type FromEnvOptions = Partial<
  Omit<AiGatewayOptions, "jwtSecret" | "encryptionKey">
>;

/**
 * The only env-backed factory. Reads the environment at call time (never at
 * module scope): `JWT_SECRET`, `AI_GATEWAY_ENCRYPTION_KEY` and `DATABASE_URL`
 * fill the required options, and `overrides` win for the rest. A host that
 * wants explicit secrets calls `createAiGateway` directly instead.
 */
export function createAiGatewayFromEnv(overrides: FromEnvOptions = {}): Elysia {
  const env = loadEnvConfig();
  return createAiGateway({
    jwtSecret: env.jwtSecret,
    encryptionKey: env.encryptionKey,
    databaseUrl: env.databaseUrl,
    ...overrides,
  });
}
