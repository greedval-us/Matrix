import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { RecordsOperation as Operation, UploadCall } from './recordsGrpc';
import type { UploadChunk as UploadFrame } from '../../../../.cache/proto/matrix/records/v1/UploadChunk';
import type { Files__Output as Files } from '../../../../.cache/proto/matrix/records/v1/Files';
import type { LocalFile, RecordsRepository } from './recordsRepository';
import { RecordsError } from './recordsErrors.ts';
import { filesMetadata } from './recordsProtocol.ts';
import { MEBIBYTE_BYTES, RECORDS_TRANSFER_LIMITS as limits } from './recordsTransferPolicy.ts';

/** Validate the whole batch before creating a transport or reading file contents. */
export async function validateUploadFiles(files: LocalFile[]) {
  if (!Array.isArray(files) || !files.length || files.length > limits.maxFiles) throw new RecordsError(`За один раз можно добавить от 1 до ${limits.maxFiles} файлов.`);
  let total = 0;
  for (const file of files) {
    if (!file || typeof file.path !== 'string' || typeof file.name !== 'string' || !file.name.trim() || !Number.isSafeInteger(file.size) || file.size < 0) throw new RecordsError('Некорректные данные выбранного файла.');
    if (file.size > limits.maxFileBytes) throw new RecordsError(`Размер одного файла не должен превышать ${limits.maxFileBytes / MEBIBYTE_BYTES} МиБ.`);
    total += file.size;
  }
  if (total > limits.maxBatchBytes) throw new RecordsError(`Общий размер выбранных файлов не должен превышать ${limits.maxBatchBytes / MEBIBYTE_BYTES} МиБ.`);
  for (const file of files) {
    let current;
    try { current = await stat(file.path); }
    catch { throw new RecordsError('Не удалось прочитать выбранный файл. Выберите его заново.'); }
    if (!current.isFile() || current.size !== file.size) throw new RecordsError('Выбранный файл изменился. Выберите его заново.');
  }
}

function waitForWrite(call: UploadCall, frame: UploadFrame, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((resolve, reject) => {
    const cleanup = () => { call.removeListener('drain', drained); signal.removeEventListener('abort', aborted); };
    const drained = () => { cleanup(); resolve(); };
    const aborted = () => { cleanup(); reject(signal.reason); };
    call.once('drain', drained);
    signal.addEventListener('abort', aborted, { once: true });
    try { if (call.write(frame)) drained(); }
    catch (error) { cleanup(); reject(error); }
  });
}

async function writeUploadFile(call: UploadCall, rowId: string, file: LocalFile, signal: AbortSignal) {
  const header = { row_id: rowId, name: file.name, size: String(file.size), mime_type: '' };
  await waitForWrite(call, { header }, signal);
  signal.throwIfAborted();
  let readBytes = 0;
  try {
    for await (const data of createReadStream(file.path, { highWaterMark: limits.chunkBytes, signal })) {
      if (!Buffer.isBuffer(data)) throw new RecordsError('Не удалось прочитать выбранный файл.');
      readBytes += data.length;
      if (readBytes > file.size) throw new RecordsError('Выбранный файл изменился во время загрузки.');
      await waitForWrite(call, { data }, signal);
    }
  } catch (error) {
    // A cancelled fs stream reports AbortError instead of the RPC status that stopped it.
    signal.throwIfAborted();
    throw error;
  }
  if (readBytes !== file.size) throw new RecordsError('Выбранный файл изменился во время загрузки.');
}

export async function uploadRecordFiles(operation: Operation, { rowId, files }: Parameters<RecordsRepository['uploadFiles']>[0]) {
  const response: PromiseWithResolvers<Files> = Promise.withResolvers();
  // Remote failures can precede local IO; retain the failure and interrupt drain waits.
  response.promise.catch(() => {});
  const failed = (error: Error) => { operation.controller.abort(error); response.reject(error); };
  const call = operation.client.uploadFiles(operation.metadataFor('uploadFiles'), operation.options, (error, value) => {
    if (error) return failed(error);
    if (!value) return failed(new RecordsError('Сервер не подтвердил загрузку файлов.'));
    response.resolve(value);
  });
  operation.calls.add(call);
  call.on('error', failed);
  const { signal } = operation.controller;
  for (const file of files) await writeUploadFile(call, rowId, file, signal);
  signal.throwIfAborted();
  call.end();
  const confirmed = filesMetadata((await response.promise).files);
  if (confirmed.length !== files.length || confirmed.some((file, index) => file.name !== files[index]?.name || file.size !== files[index]?.size)) throw new RecordsError('Сервер не подтвердил загрузку всех выбранных файлов.');
  return { files: confirmed };
}
