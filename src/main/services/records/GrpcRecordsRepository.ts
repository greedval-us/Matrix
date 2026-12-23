import type { RecordsRepository as Repository, ListRequest } from './recordsRepository';
import type { RecordsOperation as Operation, TransportOptions } from './recordsGrpc';
import type { Capabilities, RowRef, FileRef } from '../../../shared/ipc/records';
import type { RecordUpdate } from '../../../shared/recordUpdate.ts';
import { grpc } from '../../utils/grpcLoader.ts';
import { ConfigurationError, RecordsError, grpcCode, safeError } from './recordsErrors.ts';
import { RecordsTransport, unary } from './RecordsTransport.ts';
import { capabilitiesMetadata, fileReference, filesMetadata, identifier, listMetadata, recordMetadata } from './recordsProtocol.ts';
import { downloadRecordFile } from './recordsDownload.ts';
import { uploadRecordFiles, validateUploadFiles } from './recordsUpload.ts';
import { toUpdateRequest } from '../../../shared/recordUpdate.ts';

export class GrpcRecordsRepository implements Repository {
  private readonly transport: RecordsTransport;

  constructor(options: TransportOptions) {
    this.transport = new RecordsTransport(options);
  }

  async withCapabilities<T>(read: (capabilities: Capabilities, operation?: Operation) => T | Promise<T>) {
    let operation;
    try {
      let capabilities;
      try {
        operation = await this.transport.open();
        capabilities = capabilitiesMetadata(await unary(operation, 'getCapabilities', {}));
      } catch (error) {
        const code = grpcCode(error);
        if (!(error instanceof ConfigurationError) && code !== grpc.status.UNIMPLEMENTED && code !== grpc.status.UNAVAILABLE) throw error;
        capabilities = capabilitiesMetadata();
      }
      return await read(capabilities, operation);
    } catch (error) {
      throw safeError(error);
    } finally { if (operation) this.transport.finish(operation); }
  }

  getCapabilities() {
    return this.withCapabilities(capabilities => capabilities);
  }

  readPage(request: ListRequest) {
    return this.withCapabilities(async (capabilities, operation) => {
      if (!operation || !capabilities.list) return { capabilities, page: null };
      if (request.filters && !capabilities.columnFilters) {
        return { capabilities, error: 'Сервер не поддерживает фильтры по столбцам.' };
      }
      try { return { capabilities, page: await this.listOn(operation, request, { omitFiles: true }) }; }
      catch (error) { return { capabilities, error: safeError(error).message }; }
    });
  }

  async listOn(operation: Operation, { query, sort, page, pageSize, filters }: ListRequest, { omitFiles = false } = {}) {
    return listMetadata(await unary(operation, 'listRecords', {
      query, sort_key: sort?.key || '', sort_direction: sort?.direction || '', page, page_size: pageSize,
      omit_files: omitFiles, ...(filters ? { filters } : {}),
    }));
  }

  list(request: ListRequest) {
    return this.transport.execute(operation => this.listOn(operation, request));
  }

  async listFiles({ rowId }: RowRef) {
    const request = { id: identifier(rowId) };
    return this.transport.execute(async operation => filesMetadata((await unary(operation, 'listFiles', request)).files));
  }

  async createRecord({ values }: Parameters<Repository['createRecord']>[0]) {
    return this.transport.execute(async operation => recordMetadata(await unary(operation, 'createRecord', { values })));
  }

  async updateRecord(request: RecordUpdate) {
    identifier(request.rowId);
    return this.transport.execute(async operation => recordMetadata(await unary(operation, 'updateRecord', toUpdateRequest(request))));
  }

  async deleteRecord({ rowId }: RowRef): ReturnType<Repository['deleteRecord']> {
    return this.transport.execute(async operation => {
      let result;
      try { result = await unary(operation, 'deleteRecord', { id: identifier(rowId) }); }
      catch (error) {
        if (grpcCode(error) === grpc.status.FAILED_PRECONDITION) throw new RecordsError('Сначала удалите все вложения записи.');
        throw error;
      }
      if (result?.deleted !== true) throw new RecordsError('Сервер не подтвердил удаление записи.');
      return { deleted: true };
    });
  }

  async uploadFiles({ rowId, files }: Parameters<Repository['uploadFiles']>[0]) {
    identifier(rowId);
    await validateUploadFiles(files);
    return this.transport.execute(operation => uploadRecordFiles(operation, { rowId, files }), true);
  }

  async downloadFile(payload: FileRef) {
    const request = fileReference(payload);
    let operation;
    try {
      operation = await this.transport.open(true);
      const finish = this.transport.finish.bind(this.transport, operation);
      return await downloadRecordFile(operation, request, payload, finish);
    } catch (error) {
      if (operation) this.transport.finish(operation);
      throw safeError(error);
    }
  }

  async removeFile(payload: FileRef) {
    const request = fileReference(payload);
    return this.transport.execute(async operation => {
      const result = await unary(operation, 'removeFile', request);
      if (result?.deleted !== true) throw new RecordsError('Сервер не подтвердил удаление файла.');
      return { removed: true };
    });
  }

  shutdown() { this.transport.shutdown(); }
}
