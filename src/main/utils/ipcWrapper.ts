import log from "./logger.ts";

/** Оборачивает handler для ipcMain, логирует вызовы и ошибки */
export function wrapHandler<T extends unknown[], R>(channel: string, handler: (...args: T) => R) {
  return async (...args: T) => {
    try {
      log.info(`[IPC] Call ${channel}`);
      const result = await handler(...args);
      log.info(`[IPC] Success ${channel}`);
      return result;
    } catch (err) {
      log.error(`[IPC] Error ${channel}:`, err);
      throw err;
    }
  };
}
