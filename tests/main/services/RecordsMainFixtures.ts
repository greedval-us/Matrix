import type { RecordsOptions, RecordsRepository } from '../../../src/main/services/records/recordsRepository';
import type { RecordOperations } from '../../../src/main/ipc/handlers';
import fs from 'node:fs/promises';
import { RecordsService } from '../../../src/main/services/RecordsService.ts';
import { RecordsHandler } from '../../../src/main/ipc/RecordsHandler.ts';
import { ipcFixture } from './PreloadFixtures.ts';

export type TestRepository = Partial<RecordsRepository>;
type FixtureOptions = {
  repository?: TestRepository;
  dialog?: Partial<NonNullable<RecordsOptions['dialog']>>;
  fileSystem?: Partial<NonNullable<RecordsOptions['fileSystem']>>;
  createId?: () => string;
};

function unexpected(): never {
  throw new Error('Unexpected records operation');
}

const operations = {
  getCapabilities: unexpected, readPage: unexpected, list: unexpected, listFiles: unexpected,
  uploadFiles: unexpected, downloadFile: unexpected, removeFile: unexpected,
  createRecord: unexpected, updateRecord: unexpected, deleteRecord: unexpected,
};

export function fixtureService({repository, dialog, fileSystem, ...options}: FixtureOptions) {
  return new RecordsService({
    ...options,
    ...(repository && { repository: { ...operations, ...repository } }),
    dialog: { showOpenDialog: unexpected, showSaveDialog: unexpected, ...dialog },
    fileSystem: { open: fs.open, rename: fs.rename, unlink: fs.unlink, stat: fs.stat, ...fileSystem },
  });
}

export function handlerFixture(service: Partial<RecordOperations>) {
  const { ipc, requests, wrap } = ipcFixture();
  const handler = new RecordsHandler({ ...operations, ...service }, {
    ipc, wrap,
    assertSender(event) {
      if (!('trusted' in event && event.trusted)) throw new Error('untrusted sender');
    },
  });
  return { handler, requests };
}
