import { t } from "elysia";
import type { Static } from "elysia";

/**
 * Default base URL for the OPENCODE_V2 provider when no override is stored.
 * Single source of truth: used by `Provider.effectiveBaseUrl` and as the
 * `OpenCodeV2Client` constructor default.
 */
export const OPENCODE_V2_DEFAULT_BASE_URL = "https://opencode.ai/inference/v1";

/**
 * Provider type enum — the canonical set of supported AI providers.
 */
export const ProviderType = t.Union([
  t.Literal("OPENAI"),
  t.Literal("ANTHROPIC"),
  t.Literal("GEMINI"),
  t.Literal("OLLAMA"),
  t.Literal("CUSTOM_OPENAI"),
  t.Literal("OPENCODE_V2"),
]);

export type ProviderType = Static<typeof ProviderType>;

export const PROVIDER_TYPES: ProviderType[] = [
  "OPENAI",
  "ANTHROPIC",
  "GEMINI",
  "OLLAMA",
  "CUSTOM_OPENAI",
  "OPENCODE_V2",
];

/**
 * Create provider DTO — validated by Elysia `t` schema.
 * `apiKey` is encrypted at rest with AES-GCM before persistence.
 */
export const CreateProviderDTO = t.Object({
  name: t.String({
    minLength: 1,
    maxLength: 100,
    pattern: "^[a-z0-9-]+$",
    description: "Unique provider slug (lowercase, alphanumeric + hyphens)",
  }),
  displayName: t.String({
    minLength: 1,
    maxLength: 100,
    description: "Human-readable provider name",
  }),
  type: ProviderType,
  apiKey: t.String({ minLength: 1, description: "Provider API key (encrypted at rest)" }),
  baseUrl: t.Optional(t.String({ description: "Custom base URL (required for CUSTOM_OPENAI; optional override for OPENCODE_V2)" })),
  priority: t.Optional(t.Number({ minimum: 1, maximum: 1000, default: 100 })),
  config: t.Optional(t.Record(t.String(), t.Any(), { default: {} })),
});

export type CreateProviderDTO = Static<typeof CreateProviderDTO>;

export const UpdateProviderDTO = t.Partial(CreateProviderDTO);
export type UpdateProviderDTO = Static<typeof UpdateProviderDTO>;

/**
 * Provider response shape exposed to clients. Never includes the raw API key.
 */
export interface ProviderResponse {
  id: string;
  name: string;
  displayName: string;
  type: ProviderType;
  baseUrl: string | null;
  isActive: boolean;
  priority: number;
  config: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  modelsCount?: number;
  activeModelsCount?: number;
}

/**
 * Provider detail response including decrypted key material for internal use.
 * Only used within the application layer — never returned to clients.
 */
export interface ProviderWithSecret extends ProviderResponse {
  apiKey: string;
}

/**
 * Admin provider list item — flattened view of a provider with its default model.
 * Matches the API spec for GET /admin/providers.
 */
export interface AdminProviderListItem {
  id: string;
  provider: ProviderType;
  model: string | null;
  isActive: boolean;
  isDefault: boolean;
  priority: number;
  createdAt: Date;
  updatedAt: Date;
}