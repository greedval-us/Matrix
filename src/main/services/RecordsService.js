// @ts-check
import electron from 'electron';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { saveDownload } from './files/saveDownload.js';
import { fileMetadata, recordMetadata, listRequest, rowReference, fileReference } from './records/recordsPayload.js';
import { UnavailableRecordsRepository } from './records/UnavailableRecordsRepository.js';
import { normalizeControlValues } from '../../shared/constants/controlRecord.js';
import { normalizeRecordsCapabilities } from '../../shared/recordsCapabilities.js';
import { normalizeRecordUpdate } from '../../shared/recordUpdate.js';
import { selectRecordUploadFiles } from './records/recordsLocalFiles.js';

/** @typedef {import('../ipc/handlers').RecordOperations} RecordOperations */
/** @typedef {import('../../shared/ipc/records').RowRef} RowRef */
/** @typedef {import('../../shared/ipc/records').FileRef} FileRef */
/** @typedef {import('../../shared/ipc/records').ListQuery} ListQuery */

/** @implements {RecordOperations} */
export class RecordsService {
  /** @param {import('./records/recordsRepository').RecordsOptions} [options] */
  constructor({ repository = new UnavailableRecordsRepository(), dialog = electron.dialog, fileSystem = fs, createId = randomUUID } = {}) {
    this.repository = repository;
    this.dialog = dialog;
    this.fileSystem = fileSystem;
    this.createId = createId;
  }

  async getCapabilities() {
    return normalizeRecordsCapabilities(await this.repository.getCapabilities());
  }

  /** @param {'list' | 'create' | 'update' | 'delete' | 'upload' | 'download' | 'remove'} capability */
  async requireCapability(capability) {
    const capabilities = await this.getCapabilities();
    if (!capabilities[capability]) throw new Error(capabilities.message || 'Операция недоступна для этого подключения');
    return capabilities;
  }

  /** @param {ListQuery} [payload] */
  async list(payload) {
    const request = listRequest(payload);
    const capabilities = await this.requireCapability('list');
    if (request.filters && !capabilities.columnFilters) throw new Error('Сервер не поддерживает фильтры по столбцам.');
    return this.repository.list(request);
  }

  /** @param {ListQuery} [payload] */
  async readPage(payload) {
    return this.repository.readPage(listRequest(payload));
  }

  /** @param {RowRef} payload */
  async listFiles(payload) {
    const reference = rowReference(payload);
    await this.requireCapability('list');
    return (await this.repository.listFiles(reference)).map(fileMetadata);
  }

  /** @param {Pick<import('../../shared/recordUpdate.js').RecordUpdate, 'values'>} payload */
  async createRecord(payload) {
    const values = normalizeControlValues(payload?.values, { create: true });
    await this.requireCapability('create');
    return recordMetadata(await this.repository.createRecord({ values }));
  }

  /** @param {import('../../shared/recordUpdate.js').RecordUpdate} payload */
  async updateRecord(payload) {
    const request = normalizeRecordUpdate({ ...rowReference(payload), values: payload.values,
      ...(payload.expectedValues === undefined ? {} : { expectedValues: payload.expectedValues }) });
    await this.requireCapability('update');
    return recordMetadata(await this.repository.updateRecord(request));
  }

  /** @param {RowRef} payload @returns {ReturnType<RecordOperations['deleteRecord']>} */
  async deleteRecord(payload) {
    const reference = rowReference(payload);
    await this.requireCapability('delete');
    const result = await this.repository.deleteRecord(reference);
    if (result?.deleted !== true) throw new Error('Сервер не подтвердил удаление записи');
    return { deleted: true };
  }

  /** @param {RowRef} payload */
  async uploadFiles(payload) {
    const reference = rowReference(payload);
    await this.requireCapability('upload');
    const files = await selectRecordUploadFiles({ dialog: this.dialog, fileSystem: this.fileSystem });
    if (!files) return { cancelled: true, files: [] };
    const result = await this.repository.uploadFiles({ ...reference, files });
    return { cancelled: false, files: (result.files || []).map(fileMetadata) };
  }

  /** @param {FileRef} payload */
  async downloadFile(payload) {
    const reference = fileReference(payload);
    await this.requireCapability('download');
    const download = await this.repository.downloadFile(reference);
    return saveDownload(download, { dialog: this.dialog, fileSystem: this.fileSystem, createId: () => this.createId() });
  }

  /** @param {FileRef} payload @returns {ReturnType<RecordOperations['removeFile']>} */
  async removeFile(payload) {
    const reference = fileReference(payload);
    await this.requireCapability('remove');
    const result = await this.repository.removeFile(reference);
    if (result?.removed === false) throw new Error('Сервер не подтвердил удаление файла.');
    return { removed: true };
  }

  async shutdown() { await this.repository.shutdown?.(); }
}
