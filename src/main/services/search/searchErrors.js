// @ts-check
import { grpc } from '../../utils/grpcLoader.js';

/** @param {unknown} error */
export function grpcError(error) {
  if (!error) return new Error("Неизвестная ошибка сервера поиска");
  if (typeof error !== 'object') return new Error(String(error));
  const message = 'message' in error ? error.message : undefined;
  const details = String(('details' in error && error.details) || message || error);
  const code = 'code' in error ? error.code : undefined;
  switch (code) {
    case grpc.status.UNAUTHENTICATED: return new Error("Сервер отклонил API-ключ");
    case grpc.status.PERMISSION_DENIED:
      return new Error(details === "API key is already bound to another device" ? "API-ключ уже привязан к другому компьютеру" : details);
    case grpc.status.UNAVAILABLE: return new Error(`Сервер поиска недоступен: ${details}`);
    case grpc.status.INVALID_ARGUMENT: return new Error(details);
    case grpc.status.RESOURCE_EXHAUSTED: return new Error("Сервер занят. Повторите поиск через несколько секунд");
    case grpc.status.DEADLINE_EXCEEDED: return new Error("Не удалось подключиться к серверу за отведённое время. Повторите попытку");
    default: return new Error(details);
  }
}
