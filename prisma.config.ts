import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import { defineConfig } from "prisma/config";

// cwd-based env resolution — identical order to src/config/env.ts.
// Prisma commands run with the package directory as cwd, so this resolves the
// same file whether the package sits at repo root, <host>/apps/<name> or
// <host>/packages/<name>. No module-depth path derivation anywhere.
const candidates = [
  process.env.DOTENV_CONFIG_PATH,
  resolve(process.cwd(), "../../.env"),
  resolve(process.cwd(), ".env"),
].filter((p): p is string => Boolean(p));

const envPath = candidates.find((p) => existsSync(p));
if (envPath) loadEnv({ path: envPath, quiet: true });

// DATABASE_URL is resolved lazily from the environment that dotenv just
// populated; importing this module must never throw when it is absent
// (generate and migrate diff do not need a database). Migration commands
// still require it and fail with Prisma's own "datasource required" error.
const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  ...(databaseUrl
    ? { datasource: { url: databaseUrl } }
    : {}),
});
