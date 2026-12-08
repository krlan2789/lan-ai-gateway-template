# ai-gateway

One chat-completions API in front of OpenAI, Anthropic, Gemini, Ollama, and any OpenAI-compatible endpoint, with priority routing, same-tier fallback, a per-provider circuit breaker, and AES-GCM encrypted API keys.

## What this repo is

The repository **is** the package. There is no wrapper workspace, no `apps/`, no `packages/`, no `turbo.json`, and no `workspaces` field. The same folder works unchanged at the repo root, at `<host>/apps/<name>`, or at `<host>/packages/<name>`.

## Install (launcher)

1. Open a terminal at the root of the host Turborepo (the folder containing `turbo.json`).
2. Run `node-app-launcher` and enter the project name.
3. Choose **AI Gateway** from the generator list.
4. Choose `apps/` (run it as a server) or `packages/` (import it as a plugin).

The launcher copies this repository into the chosen folder and patches the `apps/*`/`packages/*` workspace glob, the root env, and `turbo.json`. It never creates `.env` and never runs migrations.

## Quick start (local)

```bash
cp .env.example .env      # then fill JWT_SECRET and AI_GATEWAY_ENCRYPTION_KEY
docker compose up -d      # Postgres 16 on localhost:5433
bun install
bun run db:generate       # writes src/generated/prisma
bun run db:migrate:prod   # applies prisma/migrations
bun run dev               # standalone server on GATEWAY_PORT (default 3002)
```

Generate the encryption key with `openssl rand -base64 32`; `JWT_SECRET` must match the host's token issuer.

## Entry points

| Import       | Reads env                                                    | Listens                    |
| ------------ | ------------------------------------------------------------ | -------------------------- |
| `.`          | No — `jwtSecret`, `encryptionKey`, and `prisma` are injected | No                         |
| `./from-env` | Yes, at call time                                            | No                         |
| `./server`   | Yes, under `import.meta.main`                                | Yes, only under that guard |

## Mount in a host (`packages/`)

```ts
import { Elysia } from "elysia";
import { createAiGateway } from "ai-gateway";
import { PrismaClient } from "@prisma/client"; // the HOST's own client

new Elysia()
  .use(createAiGateway({
    jwtSecret: process.env.JWT_SECRET!,
    encryptionKey: process.env.AI_GATEWAY_ENCRYPTION_KEY!,
    prisma: new PrismaClient() as never,
  }))
  .listen(3000);
```

## Environment

| Variable                    | Required                         | Default       |
| --------------------------- | -------------------------------- | ------------- |
| `DATABASE_URL`              | Yes, unless `prisma` is injected | —             |
| `JWT_SECRET`                | Yes                              | —             |
| `AI_GATEWAY_ENCRYPTION_KEY` | Yes                              | —             |
| `GATEWAY_PORT`              | No                               | `3002`        |
| `NODE_ENV`                  | No                               | `development` |

Resolution order (first existing file wins): `DOTENV_CONFIG_PATH` → `../../.env` → `.env`.

## Notes

- The Prisma client is generated into `src/generated/prisma`; import it from there, never from `@prisma/client`.
- Rate limiting is enabled by default and applies globally to the plugin instance.
- Domain errors keep HTTP `200` with `success:false` and the cause in `errors.code` (GAP-01), so branch on `success`, not the status code.

## Verify

Run `bun run check-types` and `bun test`. Docker- and database-dependent checks (`docker compose up -d`, `db:migrate:prod`, integration suites) must run on a Docker-capable host.
