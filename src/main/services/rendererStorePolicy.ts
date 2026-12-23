export const RENDERER_COLLECTION_KEYS = Object.freeze((["notes", "tasks", "history"] as const));

export function assertRendererStoreKey(value: unknown) {
  const key = RENDERER_COLLECTION_KEYS.find((candidate) => candidate === value);
  if (!key) {
    throw new Error("Ключ хранилища недоступен для интерфейса");
  }
  return key;
}
