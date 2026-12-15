import { grpc, loadProto } from '../../utils/grpcLoader.js';
import { createApiKeyMetadata, createGrpcChannelOptions, deadlineAfter } from '../../utils/grpcConnection.js';
import { ConfigurationError, RecordsError, safeError } from './recordsErrors.js';
import { capabilitiesMetadata, fileReference, filesMetadata, identifier, listMetadata, recordMetadata } from './recordsProtocol.js';
import { downloadRecordFile, uploadRecordFiles, validateUploadFiles } from './recordsFileTransfer.js';
import { RECORDS_TRANSFER_LIMITS } from './recordsTransferPolicy.js';
import { toUpdateRequest } from '../../../shared/recordUpdate.js';

/** Authenticated main-only adapter; one transport per operation follows current settings. */
export class GrpcRecordsRepository {
  constructor({ connectionService, dependencies = {} }) {
    this.connectionService = connectionService;
    this.grpc = dependencies.grpc || grpc;
    this.loadProto = dependencies.loadProto || loadProto;
    this.operations = new Set();
    this.closed = false;
  }

  async open(fileOperation = false) {
    if (this.closed) throw new RecordsError('Клиент записей закрыт.');
    let config;
    try { config = await this.connectionService.getResolvedConfig(); }
    catch { throw new ConfigurationError('Проверьте настройки подключения к серверу записей.'); }
    if (this.closed) throw new RecordsError('Клиент записей закрыт.');
    const credentials = this.grpc.credentials.createSsl(config.caCertificate);
    const options = createGrpcChannelOptions(config);
    const Client = this.loadProto('records.proto').matrix.records.v1.Records;
    const client = new Client(config.endpoint, credentials, options);
    const operation = { client,
      metadataFor: method => createApiKeyMetadata(this.grpc, config, client[method].path),
      options: { deadline: deadlineAfter(Math.max(config.connectionTimeoutMs, fileOperation ? RECORDS_TRANSFER_LIMITS.timeoutMs : 0)) },
      calls: new Set(), controller: new AbortController(), source: null };
    this.operations.add(operation);
    return operation;
  }

  finish(operation) {
    if (!this.operations.delete(operation)) return;
    operation.controller.abort(new RecordsError('Операция с записями отменена.'));
    operation.source?.destroy();
    for (const call of operation.calls) call.cancel();
    operation.client.close();
  }

  unary(operation, method, request) {
    return new Promise((resolve, reject) => {
      const call = operation.client[method](request, operation.metadataFor(method), operation.options, (error, response) => error ? reject(error) : resolve(response));
      operation.calls.add(call);
    });
  }

  async execute(callback, fileOperation = false) {
    let operation;
    try { operation = await this.open(fileOperation); return await callback(operation); }
    catch (error) { throw safeError(error); }
    finally { if (operation) this.finish(operation); }
  }

  async withCapabilities(read) {
    let operation;
    try {
      let capabilities;
      try {
        operation = await this.open();
        capabilities = capabilitiesMetadata(await this.unary(operation, 'getCapabilities', {}));
      } catch (error) {
        if (!(error instanceof ConfigurationError) && ![this.grpc.status.UNIMPLEMENTED, this.grpc.status.UNAVAILABLE].includes(error?.code)) throw error;
        capabilities = capabilitiesMetadata();
      }
      return await read(capabilities, operation);
    } catch (error) {
      throw safeError(error);
    } finally { if (operation) this.finish(operation); }
  }

  getCapabilities() {
    return this.withCapabilities(capabilities => capabilities);
  }

  readPage(request) {
    return this.withCapabilities(async (capabilities, operation) => {
      if (!capabilities.list) return { capabilities, page: null };
      if (request.filters && !capabilities.columnFilters) {
        return { capabilities, error: 'Сервер не поддерживает фильтры по столбцам.' };
      }
      try { return { capabilities, page: await this.listOn(operation, request, { omitFiles: true }) }; }
      catch (error) { return { capabilities, error: safeError(error).message }; }
    });
  }

  async listOn(operation, { query, sort, page, pageSize, filters }, { omitFiles = false } = {}) {
    return listMetadata(await this.unary(operation, 'listRecords', {
      query, sort_key: sort?.key || '', sort_direction: sort?.direction || '', page, page_size: pageSize,
      omit_files: omitFiles, ...(filters ? { filters } : {}),
    }));
  }

  list(request) {
    return this.execute(operation => this.listOn(operation, request));
  }

  async listFiles({ rowId }) {
    const request = { id: identifier(rowId) };
    return this.execute(async operation => filesMetadata((await this.unary(operation, 'listFiles', request)).files));
  }

  async createRecord({ values }) {
    return this.execute(async operation => recordMetadata(await this.unary(operation, 'createRecord', { values })));
  }

  async updateRecord(request) {
    identifier(request.rowId);
    return this.execute(async operation => recordMetadata(await this.unary(operation, 'updateRecord', toUpdateRequest(request))));
  }

  async deleteRecord({ rowId }) {
    return this.execute(async operation => {
      let result;
      try { result = await this.unary(operation, 'deleteRecord', { id: identifier(rowId) }); }
      catch (error) {
        if (error?.code === this.grpc.status.FAILED_PRECONDITION) throw new RecordsError('Сначала удалите все вложения записи.');
        throw error;
      }
      if (result?.deleted !== true) throw new RecordsError('Сервер не подтвердил удаление записи.');
      return { deleted: true };
    });
  }

  async uploadFiles({ rowId, files }) {
    identifier(rowId);
    await validateUploadFiles(files);
    return this.execute(operation => uploadRecordFiles(operation, { rowId, files }), true);
  }

  async downloadFile(payload) {
    const request = fileReference(payload);
    let operation;
    try {
      operation = await this.open(true);
      return await downloadRecordFile(operation, request, payload, () => this.finish(operation));
    } catch (error) {
      if (operation) this.finish(operation);
      throw safeError(error);
    }
  }

  async removeFile(payload) {
    const request = fileReference(payload);
    return this.execute(async operation => {
      const result = await this.unary(operation, 'removeFile', request);
      if (result?.deleted !== true) throw new RecordsError('Сервер не подтвердил удаление файла.');
      return { removed: true };
    });
  }

  shutdown() {
    this.closed = true;
    for (const operation of this.operations) this.finish(operation);
  }
}
