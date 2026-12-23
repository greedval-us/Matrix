import type { KeyObject } from 'node:crypto';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, randomUUID, sign } from "node:crypto";
import { linkSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

export const isDeviceApiKey = (value: string) => value.startsWith("mxk_");

function assertDeviceApiKey(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^mxk_[A-Za-z0-9_-]{43}$/.test(value)) throw new Error("Проверьте формат ключа доступа");
}

const storageError = () => new Error("Не удалось открыть защищённое хранилище приложения в этом профиле системы");

export function createDeviceIdentityStore(profileDirectory: string) {
  const filename = path.join(profileDirectory, "matrix-device-key-v1.dpapi");
  return {
    getOrCreate(create: () => string) {
      try { return readFileSync(filename, "utf8"); }
      catch (error) { if (!(error instanceof Error && 'code' in error) || error.code !== "ENOENT") throw error; }

      mkdirSync(profileDirectory, { recursive: true });
      const temporary = `${filename}.${randomUUID()}.tmp`;
      const value = create();
      try {
        writeFileSync(temporary, value, { flag: "wx", mode: 0o600, flush: true });
        // Publishing a complete file without overwrite keeps the first identity across concurrent launches.
        try { linkSync(temporary, filename); }
        catch (error) { if (!(error instanceof Error && 'code' in error) || error.code !== "EEXIST") throw error; }
        return readFileSync(filename, "utf8");
      } finally {
        try { unlinkSync(temporary); }
        catch (error) { if (!(error instanceof Error && 'code' in error) || error.code !== "ENOENT") throw error; }
      }
    },
  };
}

export interface CredentialOptions {
  safeStorage?: (Pick<Electron.SafeStorage, 'isEncryptionAvailable' | 'encryptString' | 'decryptString'>
    & Partial<Pick<Electron.SafeStorage, 'getSelectedStorageBackend'>>) | undefined;
  identityStore?: ReturnType<typeof createDeviceIdentityStore> | undefined;
  platform?: NodeJS.Platform | undefined;
}

export class DeviceAccessCredentials {
  #identity?: { privateKey: KeyObject; publicKey: string };
  private readonly safeStorage: CredentialOptions['safeStorage'];
  private readonly identityStore: CredentialOptions['identityStore'];
  private readonly platform: NodeJS.Platform;

  constructor({ safeStorage, identityStore, platform = process.platform }: CredentialOptions) {
    this.safeStorage = safeStorage;
    this.identityStore = identityStore;
    this.platform = platform;
  }

  #requireStorage() {
    if (!this.safeStorage?.isEncryptionAvailable()) throw storageError();
    if (this.platform === "linux") {
      const backend = this.safeStorage.getSelectedStorageBackend?.();
      if (!backend || backend === "basic_text" || backend === "unknown") throw storageError();
    }
    return this.safeStorage;
  }

  #encrypt(value: string) {
    try {
      return this.#requireStorage().encryptString(value).toString("base64url");
    } catch { throw storageError(); }
  }

  #decrypt(value: string) {
    try {
      return this.#requireStorage().decryptString(Buffer.from(value, "base64url"));
    } catch { throw storageError(); }
  }

  protectApiKey(apiKey: string, authority: string) {
    assertDeviceApiKey(apiKey);
    return this.#encrypt(JSON.stringify({ apiKey, authority }));
  }

  openApiKey(ciphertext: string, authority: string) {
    let saved: { authority?: unknown; apiKey?: unknown };
    try { saved = JSON.parse(this.#decrypt(ciphertext)); }
    catch { throw storageError(); }
    if (saved?.authority !== authority) throw new Error("Введите API-ключ для нового адреса или сертификата сервера");
    assertDeviceApiKey(saved.apiKey);
    return saved.apiKey;
  }

  #getIdentity() {
    if (this.#identity) return this.#identity;
    try {
      this.#requireStorage();
      if (!this.identityStore) throw storageError();
      const protectedKey = this.identityStore.getOrCreate(() => {
        const { privateKey } = generateKeyPairSync("ed25519");
        return this.#encrypt(privateKey.export({ format: "der", type: "pkcs8" }).toString("base64url"));
      });
      const privateKey = createPrivateKey({
        key: Buffer.from(this.#decrypt(protectedKey), "base64url"), format: "der", type: "pkcs8",
      });
      if (privateKey.asymmetricKeyType !== "ed25519") throw storageError();
      const publicKey = createPublicKey(privateKey).export({ format: "der", type: "spki" }).toString("base64url");
      this.#identity = { privateKey, publicKey };
      return this.#identity;
    } catch { throw storageError(); }
  }

  createSigner(apiKey: string) {
    assertDeviceApiKey(apiKey);
    const { privateKey, publicKey } = this.#getIdentity();
    const keyHash = createHash("sha256").update(apiKey).digest("hex");
    return (methodPath: string) => {
      if (!methodPath) throw new Error("Не удалось определить метод защищённого запроса");
      const time = String(Date.now());
      const nonce = randomBytes(16).toString("base64url");
      const message = Buffer.from(["matrix-device-v1", methodPath, keyHash, time, nonce].join("\n"), "utf8");
      return {
        "x-matrix-device-key": publicKey,
        "x-matrix-device-time": time,
        "x-matrix-device-nonce": nonce,
        "x-matrix-device-signature": sign(null, message, privateKey).toString("base64url"),
      };
    };
  }
}
