import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { GatewayConfigurationError } from "../domain/errors/GatewayConfigurationError";

/**
 * The three Prisma delegates the gateway uses. A host client generated from a
 * superset schema satisfies this type structurally; the plugin casts at the
 * call site when necessary because only these delegates are touched.
 */
export type GatewayPrismaClient = Pick<
  PrismaClient,
  "aiProvider" | "aiProviderModel" | "circuitBreaker"
>;

/**
 * Build a package-local PrismaClient on a `PrismaPg` adapter.
 * No connection is opened at import time; connections happen lazily on first
 * query.
 */
export function createPrismaClient(databaseUrl: string): PrismaClient {
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  return new PrismaClient({ adapter });
}

/**
 * Resolve the Prisma client to use: the injected client wins, otherwise one
 * is built from `databaseUrl`. Throws `GatewayConfigurationError` naming
 * `prisma|databaseUrl` when neither is supplied.
 */
export function resolvePrismaClient(input: {
  prisma?: PrismaClient;
  databaseUrl?: string;
}): PrismaClient {
  if (input.prisma) return input.prisma;
  if (input.databaseUrl) return createPrismaClient(input.databaseUrl);
  throw new GatewayConfigurationError(["prisma|databaseUrl"]);
}
