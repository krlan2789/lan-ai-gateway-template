/**
 * Env-resolution unit tests for `readEnv` / `loadEnvConfig`.
 *
 * Uses `process.env` mutation and restore — never real `.env` files in the
 * repository. File discovery between `../../.env` and `.env` depends on
 * `process.cwd()` and is therefore covered by the three-placement simulation
 * (Phase 05, Step 9), not by these unit tests; what is proven here is the
 * `DOTENV_CONFIG_PATH` override (step 1 of the resolution order), the value
 * mapping, the defaults, and the aggregated configuration error.
 *
 * NOTE: `ensureEnvLoaded` is intentionally once-per-process, so the
 * `DOTENV_CONFIG_PATH` case MUST be the first test in this file.
 */

import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readEnv, loadEnvConfig } from "./env";
import { GatewayConfigurationError } from "../domain/errors/GatewayConfigurationError";

const MANAGED_KEYS = [
  "DATABASE_URL",
  "JWT_SECRET",
  "AI_GATEWAY_ENCRYPTION_KEY",
  "GATEWAY_PORT",
  "NODE_ENV",
  "DOTENV_CONFIG_PATH",
] as const;

let savedEnv: Record<string, string | undefined>;

beforeEach(() => {
  savedEnv = {};
  for (const key of MANAGED_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of MANAGED_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
});

describe("env resolution", () => {
  it("DOTENV_CONFIG_PATH wins over file discovery (resolution step 1)", async () => {
    const fixturePath = join(tmpdir(), "ai-gateway-env-fixture.env");
    await Bun.write(
      fixturePath,
      [
        'DATABASE_URL="db://fixture-from-dotenv-config-path"',
        'JWT_SECRET="fixture-jwt-secret"',
        'AI_GATEWAY_ENCRYPTION_KEY="fixture-encryption-key"',
        "GATEWAY_PORT=4444",
        'NODE_ENV="test"',
        "",
      ].join("\n"),
    );

    process.env.DOTENV_CONFIG_PATH = fixturePath;

    const env = readEnv();

    expect(env.databaseUrl).toBe("db://fixture-from-dotenv-config-path");
    expect(env.jwtSecret).toBe("fixture-jwt-secret");
    expect(env.encryptionKey).toBe("fixture-encryption-key");
    expect(env.port).toBe(4444);
    expect(env.nodeEnv).toBe("test");
  });

  it("loadEnvConfig throws GatewayConfigurationError listing every missing secret", () => {
    process.env.DATABASE_URL = "db://fully-set";

    let caught: unknown;
    try {
      loadEnvConfig();
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(GatewayConfigurationError);
    const error = caught as GatewayConfigurationError;
    expect(error.code).toBe("CONFIGURATION_ERROR");
    expect(error.missingKeys).toEqual(["JWT_SECRET", "AI_GATEWAY_ENCRYPTION_KEY"]);
    expect(error.message).toContain("JWT_SECRET");
    expect(error.message).toContain("AI_GATEWAY_ENCRYPTION_KEY");
    expect(error.message).not.toContain("DATABASE_URL");
  });

  it("loadEnvConfig throws when DATABASE_URL is missing too", () => {
    process.env.JWT_SECRET = "secret";
    process.env.AI_GATEWAY_ENCRYPTION_KEY = "key";

    expect(() => loadEnvConfig()).toThrow(GatewayConfigurationError);
    try {
      loadEnvConfig();
    } catch (error) {
      expect((error as GatewayConfigurationError).missingKeys).toEqual([
        "DATABASE_URL",
      ]);
    }
  });

  it("returns a typed GatewayEnv with all values set", () => {
    process.env.DATABASE_URL = "db://full";
    process.env.JWT_SECRET = "jwt-secret";
    process.env.AI_GATEWAY_ENCRYPTION_KEY = "enc-key";
    process.env.GATEWAY_PORT = "3100";
    process.env.NODE_ENV = "production";

    const env = loadEnvConfig();

    expect(env).toEqual({
      databaseUrl: "db://full",
      jwtSecret: "jwt-secret",
      encryptionKey: "enc-key",
      port: 3100,
      nodeEnv: "production",
    });
    expect(typeof env.port).toBe("number");
  });

  it("defaults GATEWAY_PORT to 3002 when absent or invalid", () => {
    process.env.DATABASE_URL = "db://full";
    process.env.JWT_SECRET = "jwt-secret";
    process.env.AI_GATEWAY_ENCRYPTION_KEY = "enc-key";

    expect(loadEnvConfig().port).toBe(3002);

    process.env.GATEWAY_PORT = "not-a-number";
    expect(loadEnvConfig().port).toBe(3002);

    process.env.GATEWAY_PORT = "3005";
    expect(loadEnvConfig().port).toBe(3005);
  });

  it("defaults NODE_ENV to development and rejects unknown values", () => {
    process.env.DATABASE_URL = "db://full";
    process.env.JWT_SECRET = "jwt-secret";
    process.env.AI_GATEWAY_ENCRYPTION_KEY = "enc-key";

    expect(loadEnvConfig().nodeEnv).toBe("development");

    process.env.NODE_ENV = "staging";
    expect(loadEnvConfig().nodeEnv).toBe("development");
  });

  it("readEnv never throws when nothing is set", () => {
    const env = readEnv();

    expect(env.databaseUrl).toBeUndefined();
    expect(env.jwtSecret).toBeUndefined();
    expect(env.encryptionKey).toBeUndefined();
    expect(env.port).toBe(3002);
    expect(env.nodeEnv).toBe("development");
  });
});
