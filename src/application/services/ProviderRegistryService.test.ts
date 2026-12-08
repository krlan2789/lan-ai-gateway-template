/**
 * ProviderRegistryService unit tests — provider-type validation at create time.
 *
 * Uses a mocked IProviderRepository and a stub IApiKeyCipher (no database,
 * no network). The fire-and-forget auto-discovery on create exits early
 * because `findById` returns null, so no upstream call is ever attempted.
 */

import { describe, it, expect, beforeEach, vi } from "bun:test";
import { ProviderRegistryService } from "./ProviderRegistryService";
import { Provider } from "../../domain/entities/Provider";
import { ValidationError } from "../../domain/errors/ValidationError";
import type { IProviderRepository } from "../../domain/interfaces/IProviderRepository";
import type { IApiKeyCipher } from "../../domain/interfaces/IApiKeyCipher";
import type { CreateProviderDTO, ProviderResponse } from "../../types/ai-gateway";

function makeProviderEntity(type: Provider["type"], baseUrl: string | null): Provider {
  return new Provider(
    "prov_oc",
    "opencode",
    "OpenCode V2",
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

describe("ProviderRegistryService.createProvider", () => {
  let service: ProviderRegistryService;
  let repository: IProviderRepository;
  let cipher: IApiKeyCipher;
  let encryptSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    repository = {
      findAll: vi.fn(),
      findById: vi.fn(),
      findByName: vi.fn(),
      findActive: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deactivate: vi.fn(),
      delete: vi.fn(),
      findModelsByProvider: vi.fn(),
      findActiveModelsByTier: vi.fn(),
      findModelByProviderAndId: vi.fn(),
      createModel: vi.fn(),
      updateModel: vi.fn(),
      deleteModel: vi.fn(),
    } as unknown as IProviderRepository;

    // The auto-discovery fire-and-forget resolves the provider by id; returning
    // null makes ModelDiscoveryService exit before building any client/fetch.
    (repository.findById as ReturnType<typeof vi.fn>).mockResolvedValue(null);
    (repository.findByName as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    encryptSpy = vi.fn(async (plaintext: string) => ({
      ciphertext: `enc(${plaintext})`,
      iv: "stub-iv",
    }));
    cipher = {
      encrypt: encryptSpy as unknown as IApiKeyCipher["encrypt"],
      decrypt: vi.fn(async (ciphertext: string) => ciphertext),
    };

    service = new ProviderRegistryService(repository, cipher);
  });

  it("should accept an OPENCODE_V2 provider without a baseUrl", async () => {
    const dto: CreateProviderDTO = {
      name: "opencode",
      displayName: "OpenCode V2",
      type: "OPENCODE_V2",
      apiKey: "sk-test",
    };
    const created = makeProviderEntity("OPENCODE_V2", null);
    (repository.create as ReturnType<typeof vi.fn>).mockResolvedValue(created);

    const result: ProviderResponse = await service.createProvider(dto);

    expect(repository.create).toHaveBeenCalledTimes(1);
    expect(repository.create).toHaveBeenCalledWith(dto, expect.objectContaining({ ciphertext: expect.any(String), iv: expect.any(String) }));
    expect(result.type).toBe("OPENCODE_V2");
    expect(result.baseUrl).toBeNull();
  });

  it("should reject a CUSTOM_OPENAI provider without a baseUrl", async () => {
    const dto: CreateProviderDTO = {
      name: "custom",
      displayName: "Custom",
      type: "CUSTOM_OPENAI",
      apiKey: "sk-test",
    };

    await expect(service.createProvider(dto)).rejects.toThrow(ValidationError);
    await expect(service.createProvider(dto)).rejects.toThrow("CUSTOM_OPENAI providers require a baseUrl");
    expect(repository.create).not.toHaveBeenCalled();
  });

  it("should encrypt the API key through the injected cipher, never in plaintext", async () => {
    const dto: CreateProviderDTO = {
      name: "opencode",
      displayName: "OpenCode V2",
      type: "OPENCODE_V2",
      apiKey: "sk-plaintext-key",
    };
    const created = makeProviderEntity("OPENCODE_V2", null);
    (repository.create as ReturnType<typeof vi.fn>).mockResolvedValue(created);

    await service.createProvider(dto);

    expect(encryptSpy).toHaveBeenCalledTimes(1);
    expect(encryptSpy).toHaveBeenCalledWith("sk-plaintext-key");

    const [, encrypted] = (repository.create as ReturnType<typeof vi.fn>).mock.calls[0] as [
      CreateProviderDTO,
      { ciphertext: string; iv: string },
    ];
    expect(encrypted.ciphertext).not.toBe(dto.apiKey);
    expect(encrypted.ciphertext).toBe("enc(sk-plaintext-key)");
    expect(encrypted.iv).toBe("stub-iv");
  });
});
