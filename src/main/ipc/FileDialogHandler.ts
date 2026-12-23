import type { FileService } from '../services/FileService.ts';
import type { Handlers } from './handlers';
import electron from "electron";
import { IPC_CHANNELS as channels } from "../../shared/constants/ipcChannels.ts";
import { registerIpcHandlers } from "./registerIpcHandlers.ts";
import { wrapHandler } from "../utils/ipcWrapper.ts";

export class FileDialogHandler {
  private readonly ipc: Electron.IpcMain;
  private unregister?: () => void;
  private readonly wrap: typeof wrapHandler;
  private readonly fileService: FileService;

  constructor(fileService: FileService, { ipc = electron.ipcMain, wrap = wrapHandler } = {}) {
    this.fileService = fileService;
    this.ipc = ipc;
    this.wrap = wrap;
  }

  register() {
    this.unregister?.();
    const requests: Handlers<'dialog' | 'file'> = {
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
