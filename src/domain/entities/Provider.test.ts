/**
 * Provider entity unit tests — effectiveBaseUrl defaults and override rules.
 */

import { describe, it, expect } from "bun:test";
import { Provider } from "./Provider";
import { OPENCODE_V2_DEFAULT_BASE_URL } from "../types/provider.types";

function makeProvider(type: Provider["type"], baseUrl: string | null): Provider {
  return new Provider(
    "prov_1",
    "test-provider",
    "Test Provider",
    type,
    baseUrl,
    true,
    100,
    {},
    new Date(),
    new Date(),
    "ciphertext",
    "iv"
  );
}

describe("Provider.effectiveBaseUrl", () => {
  it("should return the OpenCode default for OPENCODE_V2 with a null baseUrl", () => {
    const provider = makeProvider("OPENCODE_V2", null);

    expect(provider.effectiveBaseUrl).toBe("https://opencode.ai/inference/v1");
    expect(provider.effectiveBaseUrl).toBe(OPENCODE_V2_DEFAULT_BASE_URL);
  });

  it("should strip a trailing slash from an OPENCODE_V2 baseUrl override", () => {
    const provider = makeProvider("OPENCODE_V2", "https://proxy.example/v1/");

    expect(provider.effectiveBaseUrl).toBe("https://proxy.example/v1");
  });

  it("should return the OpenCode default for an empty-string baseUrl override", () => {
    const provider = makeProvider("OPENCODE_V2", "");

    expect(provider.effectiveBaseUrl).toBe(OPENCODE_V2_DEFAULT_BASE_URL);
  });

  it("should keep requiresBaseUrl false for OPENCODE_V2 and true only for CUSTOM_OPENAI", () => {
    expect(makeProvider("OPENCODE_V2", null).requiresBaseUrl).toBe(false);
    expect(makeProvider("CUSTOM_OPENAI", null).requiresBaseUrl).toBe(true);
  });
});
