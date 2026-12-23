import { grpcCode } from '../../utils/grpcConnection.ts';
import { grpc } from '../../utils/grpcLoader.ts';

export class RecordsError extends Error {}
export class ConfigurationError extends RecordsError {}

const GRPC_ERROR_MESSAGES: Readonly<Record<number, string>> = Object.freeze({
  [grpc.status.ABORTED]: 'Другой пользователь изменил эти поля. Скопируйте свои правки, закройте форму и обновите таблицу.',
  [grpc.status.UNAUTHENTICATED]: 'Сервер отклонил API-ключ.',
  [grpc.status.PERMISSION_DENIED]: 'Недостаточно прав для операции с записями.',
  [grpc.status.UNAVAILABLE]: 'Сервер записей недоступен.',
  [grpc.status.UNIMPLEMENTED]: 'Сервер не поддерживает раздел «Контроль».',
  [grpc.status.NOT_FOUND]: 'Запись или файл не найдены.',
  [grpc.status.INVALID_ARGUMENT]: 'Сервер отклонил данные записи или файла.',
  [grpc.status.RESOURCE_EXHAUSTED]: 'Превышен лимит файлов или сервер занят.',
  [grpc.status.DEADLINE_EXCEEDED]: 'Истекло время ожидания ответа сервера записей.',
  [grpc.status.CANCELLED]: 'Операция с записями отменена.',
  [grpc.status.FAILED_PRECONDITION]: 'Операция недоступна для текущего состояния записи.',
});

export { grpcCode };

export function safeError(error: unknown) {
  if (error instanceof RecordsError) return error;
  const code = grpcCode(error);
  const message = code === undefined ? undefined : GRPC_ERROR_MESSAGES[code];
  return new RecordsError(message || 'Не удалось выполнить операцию с записями. Повторите попытку.');
}
