import type { RecordOperations } from '../ipc/handlers';
import type { RowRef, FileRef, ListQuery } from '../../shared/ipc/records';
import type { RecordsOptions } from './records/recordsRepository';
import type { RecordUpdate, RecordInput } from '../../shared/recordUpdate.ts';
import electron from 'electron';
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { saveDownload } from './files/saveDownload.ts';
import { fileMetadata, recordMetadata, listRequest, rowReference, fileReference } from './records/recordsPayload.ts';
import { UnavailableRecordsRepository } from './records/UnavailableRecordsRepository.ts';
import { normalizeControlValues } from '../../shared/constants/controlRecord.ts';
import { normalizeRecordsCapabilities } from '../../shared/recordsCapabilities.ts';
import { normalizeRecordUpdate } from '../../shared/recordUpdate.ts';
import { selectRecordUploadFiles } from './records/recordsLocalFiles.ts';

type Dependencies = Required<RecordsOptions>;

export class RecordsService implements RecordOperations {
  private readonly repository: Dependencies['repository'];
  private readonly dialog: Dependencies['dialog'];
  private readonly fileSystem: Dependencies['fileSystem'];
  private readonly createId: Dependencies['createId'];

  constructor({ repository = new UnavailableRecordsRepository(), dialog = electron.dialog, fileSystem = fs, createId = randomUUID }: RecordsOptions = {}) {
    this.repository = repository;
    this.dialog = dialog;
    this.fileSystem = fileSystem;
    this.createId = createId;
  }

  async getCapabilities() {
    return normalizeRecordsCapabilities(await this.repository.getCapabilities());
  }

  async requireCapability(capability: 'list' | 'create' | 'update' | 'delete' | 'upload' | 'download' | 'remove') {
    const capabilities = await this.getCapabilities();
    if (!capabilities[capability]) throw new Error(capabilities.message || 'Операция недоступна для этого подключения');
    return capabilities;
  }

  async list(payload?: unknown) {
    const request = listRequest(payload);
    const capabilities = await this.requireCapability('list');
    if (request.filters && !capabilities.columnFilters) throw new Error('Сервер не поддерживает фильтры по столбцам.');
    return this.repository.list(request);
  }

  async readPage(payload?: ListQuery) {
    return this.repository.readPage(listRequest(payload));
  }

  async listFiles(payload: RowRef) {
    const reference = rowReference(payload);
    await this.requireCapability('list');
    return (await this.repository.listFiles(reference)).map(fileMetadata);
  }

  async createRecord(payload: Pick<RecordUpdate, 'values'>) {
    const values = normalizeControlValues(payload?.values, { create: true });
    await this.requireCapability('create');
    return recordMetadata(await this.repository.createRecord({ values }));
  }

  async updateRecord(payload: RecordInput) {
    const request = normalizeRecordUpdate({ ...rowReference(payload), values: payload.values,
      ...(payload.expectedValues === undefined ? {} : { expectedValues: payload.expectedValues }) });
    await this.requireCapability('update');
    return recordMetadata(await this.repository.updateRecord(request));
  }

  async deleteRecord(payload: RowRef): ReturnType<RecordOperations['deleteRecord']> {
    const reference = rowReference(payload);
    await this.requireCapability('delete');
    const result = await this.repository.deleteRecord(reference);
    if (result?.deleted !== true) throw new Error('Сервер не подтвердил удаление записи');
    return { deleted: true };
  }

  async uploadFiles(payload: Parameters<typeof rowReference>[0]) {
    const reference = rowReference(payload);
    await this.requireCapability('upload');
    const files = await selectRecordUploadFiles({ dialog: this.dialog, fileSystem: this.fileSystem });
    if (!files) return { cancelled: true, files: [] };
    const result = await this.repository.uploadFiles({ ...reference, files });
    return { cancelled: false, files: (result.files || []).map(fileMetadata) };
  }

  async downloadFile(payload: Parameters<typeof fileReference>[0]) {
    const reference = fileReference(payload);
    await this.requireCapability('download');
    const download = await this.repository.downloadFile(reference);
    return saveDownload(download, { dialog: this.dialog, fileSystem: this.fileSystem, createId: () => this.createId() });
  }

  async removeFile(payload: FileRef): ReturnType<RecordOperations['removeFile']> {
    const reference = fileReference(payload);
    await this.requireCapability('remove');
    const result = await this.repository.removeFile(reference);
    if (result?.removed === false) throw new Error('Сервер не подтвердил удаление файла.');
    return { removed: true };
  }

  async shutdown() { await this.repository.shutdown?.(); }
}
