import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotenv } from "dotenv";
import { GatewayConfigurationError } from "../domain/errors/GatewayConfigurationError";

/**
 * Resolved gateway environment. Secrets and the database URL are required;
 * `port` and `nodeEnv` always carry their defaults.
 */
export interface GatewayEnv {
  databaseUrl: string;
  jwtSecret: string;
  encryptionKey: string;
  port: number;
  nodeEnv: "development" | "production" | "test";
}

const NODE_ENV_VALUES: readonly GatewayEnv["nodeEnv"][] = [
  "development",
  "production",
  "test",
];

const DEFAULT_PORT = 3002;

let loaded = false;

/**
 * Load the first existing env file into `process.env` (once per process).
 *
 * Resolution order (first existing file wins):
 *   1. `process.env.DOTENV_CONFIG_PATH`
 *   2. `resolve(process.cwd(), "../../.env")` — host Turborepo root when the
 *      package sits in `apps/<name>` or `packages/<name>`
 *   3. `resolve(process.cwd(), ".env")` — repo-root local development
 *
 * cwd-based: no module-depth path derivation. `dotenv` never overrides
 * variables already present in `process.env`. Importing this module never
 * reads or throws; loading happens on the first `readEnv()`/`loadEnvConfig()`
 * call.
 */
function ensureEnvLoaded(): void {
  if (loaded) return;
  loaded = true;

  const candidates = [
    process.env.DOTENV_CONFIG_PATH,
    resolve(process.cwd(), "../../.env"),
    resolve(process.cwd(), ".env"),
  ].filter((p): p is string => Boolean(p));

  const envPath = candidates.find((p) => existsSync(p));
  if (envPath) loadDotenv({ path: envPath, quiet: true });
}

/**
 * Read the current environment without validating it. Never throws.
 * Secrets are only present when set; `port` and `nodeEnv` always resolve
 * (defaulting to 3002 and "development").
 */
export function readEnv(): Partial<GatewayEnv> {
  ensureEnvLoaded();

  const result: Partial<GatewayEnv> = {};

  if (process.env.DATABASE_URL) result.databaseUrl = process.env.DATABASE_URL;
  if (process.env.JWT_SECRET) result.jwtSecret = process.env.JWT_SECRET;
  if (process.env.AI_GATEWAY_ENCRYPTION_KEY) {
    result.encryptionKey = process.env.AI_GATEWAY_ENCRYPTION_KEY;
  }

  const rawPort = process.env.GATEWAY_PORT;
  const parsedPort = rawPort !== undefined ? Number.parseInt(rawPort, 10) : Number.NaN;
  result.port = Number.isNaN(parsedPort) ? DEFAULT_PORT : parsedPort;

  const rawNodeEnv = process.env.NODE_ENV;
  result.nodeEnv = NODE_ENV_VALUES.includes(rawNodeEnv as GatewayEnv["nodeEnv"])
    ? (rawNodeEnv as GatewayEnv["nodeEnv"])
    : "development";

  return result;
}

/**
 * Read and validate the environment. Throws a single
 * `GatewayConfigurationError` naming every missing variable.
 */
export function loadEnvConfig(): GatewayEnv {
  const env = readEnv();

  const missing: string[] = [];
  const databaseUrl = requireValue(env.databaseUrl, "DATABASE_URL", missing);
  const jwtSecret = requireValue(env.jwtSecret, "JWT_SECRET", missing);
  const encryptionKey = requireValue(
    env.encryptionKey,
    "AI_GATEWAY_ENCRYPTION_KEY",
    missing,
  );

  if (missing.length > 0) throw new GatewayConfigurationError(missing);

  return {
    databaseUrl,
    jwtSecret,
    encryptionKey,
    port: env.port ?? DEFAULT_PORT,
    nodeEnv: env.nodeEnv ?? "development",
  };
}

function requireValue(
  value: string | undefined,
  key: string,
  missing: string[],
): string {
  if (!value) {
    missing.push(key);
    return "";
  }
  return value;
}
