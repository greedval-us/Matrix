import { Readable } from 'node:stream';
import type { RecordsOperation as Operation } from './recordsGrpc';
import type { DownloadChunk__Output as DownloadFrame } from '../../../../.cache/proto/matrix/records/v1/DownloadChunk';
import type { FileReference } from '../../../../.cache/proto/matrix/records/v1/FileReference';
import type { FileRef } from '../../../shared/ipc/records';
import { RecordsError, safeError } from './recordsErrors.ts';
import { fileMetadata } from './recordsProtocol.ts';
import { RECORDS_TRANSFER_LIMITS as limits } from './recordsTransferPolicy.ts';

async function* downloadBytes(iterator: AsyncIterator<DownloadFrame>, file: ReturnType<typeof fileMetadata>) {
  let received = 0;
  try {
    for (;;) {
      const frame = await iterator.next();
      if (frame.done) break;
      const data = frame.value.data;
      if (frame.value.file || !Buffer.isBuffer(data) || data.length > limits.chunkBytes) throw new RecordsError('Сервер вернул некорректный ответ потока файла.');
      received += data.length;
      if (received > file.size) throw new RecordsError('Размер скачанного файла не совпадает с метаданными.');
      yield data;
    }
    if (received !== file.size) throw new RecordsError('Размер скачанного файла не совпадает с метаданными.');
  } catch (error) { throw safeError(error); }
}

/** The repository retains operation ownership until this returned stream closes. */
export async function downloadRecordFile(operation: Operation, request: FileReference, payload: FileRef, finish: () => void) {
  const call = operation.client.downloadFile(request, operation.metadataFor('downloadFile'), operation.options);
  operation.calls.add(call);
  const iterator: AsyncIterator<DownloadFrame> = call[Symbol.asyncIterator]();
  const first = await iterator.next();
  if (first.done || !first.value.file || first.value.data) throw new RecordsError('Сервер не вернул метаданные файла.');
  const file = fileMetadata(first.value.file);
  if (file.id !== payload.fileId) throw new RecordsError('Сервер вернул метаданные другого файла.');
  const source = Readable.from(downloadBytes(iterator, file), { objectMode: false, highWaterMark: limits.chunkBytes });
  operation.source = source;
  const destroyIterator = source._destroy;
  source._destroy = (error, callback) => {
    // Cancel before generator.return(): it may itself be waiting on gRPC.
    finish();
    destroyIterator.call(source, error, callback);
  };
  return { name: file.name, stream: source };
}
