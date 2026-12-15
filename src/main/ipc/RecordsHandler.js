// @ts-check
import electron from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { IPC_CHANNELS as channels } from '../../shared/constants/ipcChannels.js';
import { registerIpcHandlers } from './registerIpcHandlers.js';
import { wrapHandler } from '../utils/ipcWrapper.js';

const rendererPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../build/renderer/index.html');

/** @param {import('electron').IpcMainInvokeEvent} event */
export function assertRecordsSender(event, { filePath = rendererPath, devServerUrl = !electron.app?.isPackaged && process.env.MATRIX_DEV_SERVER_URL } = {}) {
  if (!event?.senderFrame || (event.sender?.mainFrame && event.senderFrame !== event.sender.mainFrame)) throw new Error('Недопустимый источник запроса');
  try {
    const url = new URL(event.senderFrame.url);
    if (url.protocol === 'file:') {
      const actual = path.resolve(fileURLToPath(url));
      const expected = path.resolve(filePath);
      if (process.platform === 'win32' ? actual.toLowerCase() === expected.toLowerCase() : actual === expected) return;
    }
    if (devServerUrl && ['http:', 'https:'].includes(url.protocol) && url.origin === new URL(devServerUrl).origin) return;
  } catch {}
  throw new Error('Недопустимый источник запроса');
}

export class RecordsHandler {
  /** @param {import('./handlers').RecordOperations} service */
  constructor(service, { ipc = electron.ipcMain, wrap = wrapHandler, assertSender = assertRecordsSender } = {}) {
    this.service = service;
    this.ipc = ipc;
    this.wrap = wrap;
    this.assertSender = assertSender;
  }

  register() {
    this.unregister?.();
    const service = this.service;
    /** @param {import('electron').IpcMainInvokeEvent} event */
    const authorized = event => {
      this.assertSender(event);
      return service;
    };
    /** @type {import('./handlers').Handlers<'records'>} */
    const requests = {
      [channels.records.getCapabilities]: event => authorized(event).getCapabilities(),
      [channels.records.list]: (event, payload) => authorized(event).list(payload),
      [channels.records.readPage]: (event, payload) => authorized(event).readPage(payload),
      [channels.records.listFiles]: (event, payload) => authorized(event).listFiles(payload),
      [channels.records.createRecord]: (event, payload) => authorized(event).createRecord(payload),
      [channels.records.updateRecord]: (event, payload) => authorized(event).updateRecord(payload),
      [channels.records.deleteRecord]: (event, payload) => authorized(event).deleteRecord(payload),
      [channels.records.uploadFiles]: (event, payload) => authorized(event).uploadFiles(payload),
      [channels.records.downloadFile]: (event, payload) => authorized(event).downloadFile(payload),
      [channels.records.removeFile]: (event, payload) => authorized(event).removeFile(payload),
    };
    this.unregister = registerIpcHandlers(this.ipc, requests, {}, this.wrap);
  }

  async shutdown() {
    this.unregister?.();
    await this.service.shutdown?.();
  }
}
