// @ts-check
import electron from "electron";
import { IPC_CHANNELS as channels } from "../../shared/constants/ipcChannels.js";
import { registerIpcHandlers } from "./registerIpcHandlers.js";
import { wrapHandler } from "../utils/ipcWrapper.js";

export class FileDialogHandler {
  /** @param {import('../services/FileService.js').FileService} fileService */
  constructor(fileService, { ipc = electron.ipcMain, wrap = wrapHandler } = {}) {
    this.fileService = fileService;
    this.ipc = ipc;
    this.wrap = wrap;
  }

  register() {
    this.unregister?.();
    /** @type {import('./handlers').Handlers<'dialog' | 'file'>} */
    const requests = {
      [channels.dialog.openFile]: () => this.fileService.openFile(),
      [channels.dialog.openFolder]: () => this.fileService.openFolder(),
      [channels.dialog.saveFile]: (_, payload) => this.fileService.saveFile(payload?.defaultName, payload?.filters),
      [channels.file.read]: (_, filePath) => this.fileService.readFile(filePath),
      [channels.file.write]: (_, { filePath, data, isBinary }) => this.fileService.writeFile(filePath, data, isBinary),
    };
    this.unregister = registerIpcHandlers(this.ipc, requests, {}, this.wrap);
  }

  shutdown() { this.unregister?.(); }
}
