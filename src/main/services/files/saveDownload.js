// @ts-check
/** @typedef {import('./transfer').Download} Download */
/** @typedef {import('./transfer').SaveOptions} SaveOptions */
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

/** @param {string} value */
function suggestedFilename(value) {
  // A remote name is display data, never a path. Handle both slash conventions
  // even if this client is later packaged for a different operating system.
  const basename = path.posix.basename(path.win32.basename(String(value || 'Файл')));
  const sanitized = basename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/g, '');
  return sanitized && !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(sanitized) ? sanitized : 'Файл';
}

/** @param {Download['stream']} source */
async function closeSource(source) {
  if (typeof source?.destroy === 'function') source.destroy();
  else if (typeof source?.return === 'function') await source.return();
}

/**
 * Owns the remote source and temporary file until cancellation, failure or publication.
 * @param {Download} download
 * @param {SaveOptions} options
 * @returns {Promise<import('../../../shared/ipc/files').SaveResult>}
 */
export async function saveDownload(download, { dialog, fileSystem, createId }) {
  const source = download?.stream;
  /** @type {unknown} */
  let sourceError;
  /** @param {Error} error */
  const rememberError = (error) => { sourceError = error; };
  source?.on?.('error', rememberError);
  /** @type {string | undefined} */
  let ownedPath;
  /** @type {import('node:fs/promises').FileHandle | undefined} */
  let handle;
  let failed = false;
  let primaryError;
  try {
    if (!source || typeof source[Symbol.asyncIterator] !== 'function') throw new Error('Сервер не вернул поток файла');
    const selection = await dialog.showSaveDialog({ title: 'Сохранить файл', defaultPath: suggestedFilename(download.name) });
    if (selection.canceled) return { cancelled: true, saved: false };
    if (typeof selection.filePath !== 'string' || !path.isAbsolute(selection.filePath) || selection.filePath.includes('\0')) {
      throw new Error('Не удалось выбрать путь для сохранения');
    }
    if (sourceError) throw sourceError;
    const temporaryPath = path.join(path.dirname(selection.filePath), `.${path.basename(selection.filePath)}.${createId()}.part`);
    handle = await fileSystem.open(temporaryPath, 'wx');
    ownedPath = temporaryPath;
    // pipeline propagates failures and applies backpressure without loading
    // the entire file into renderer or main memory.
    await pipeline(source, handle.createWriteStream());
    await fileSystem.rename(temporaryPath, selection.filePath);
    ownedPath = undefined;
    return { cancelled: false, saved: true };
  } catch (error) {
    failed = true;
    primaryError = error;
    throw error;
  } finally {
    const cleanupErrors = [];
    // Close handles before unlinking on Windows, but attempt each cleanup even
    // when a preceding one fails. The transfer failure remains the main error.
    for (const cleanup of [
      () => handle?.close(),
      () => closeSource(source),
      () => source?.removeListener?.('error', rememberError),
      () => ownedPath ? fileSystem.unlink(ownedPath) : undefined,
    ]) {
      try { await cleanup(); }
      catch (error) { cleanupErrors.push(error); }
    }
    if (cleanupErrors.length) {
      if (failed) {
        // Keep the original error identity/message for IPC and logging. Some
        // adapters may throw frozen or primitive errors; those still win.
        try { Object.defineProperty(primaryError, 'cleanupErrors', { value: cleanupErrors, configurable: true }); }
        catch {}
      } else {
        const [cause] = cleanupErrors;
        const message = cause instanceof Error && cause.message || 'Не удалось завершить работу с файлом';
        throw new AggregateError(cleanupErrors, message, { cause });
      }
    }
  }
}
