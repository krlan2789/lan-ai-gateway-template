import { loadEnvConfig } from "./config/env";
import { createAiGateway } from "./plugin";

export * from "./plugin";
export { createAiGatewayFromEnv } from "./from-env";
export type { AiGatewayOptions } from "./plugin";

// The package's only listening point — executed only when this file is the
// Bun entry point. Importing `./server` reads no env, binds nothing, and
// throws nothing.
if (import.meta.main) {
  const cfg = loadEnvConfig();
  const app = createAiGateway({
    jwtSecret: cfg.jwtSecret,
    encryptionKey: cfg.encryptionKey,
    databaseUrl: cfg.databaseUrl,
  });
  app.listen(cfg.port);
  console.log(`AI Gateway listening on http://localhost:${cfg.port}`);
  console.log(`Swagger UI: http://localhost:${cfg.port}/docs`);
}
