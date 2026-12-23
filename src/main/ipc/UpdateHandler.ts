import type { UpdateOperations, Handlers } from './handlers';
import electron from 'electron';
import path from 'node:path';
import { APP_DISPLAY_NAME } from '../../shared/constants/appDisplayName.ts';
import { IPC_CHANNELS as channels } from '../../shared/constants/ipcChannels.ts';
import { registerIpcHandlers } from './registerIpcHandlers.ts';

export class UpdateHandler {
  private readonly ipc: Electron.IpcMain;
  private unregister?: () => void;
  private readonly service: UpdateOperations;
  private readonly app: Electron.App;
  private readonly dialog: Electron.Dialog;
  private readonly windows: typeof electron.BrowserWindow;
  private unsubscribe?: () => void;

  constructor(service: UpdateOperations, { ipc = electron.ipcMain, app = electron.app, dialog = electron.dialog, windows = electron.BrowserWindow } = {}) {
    this.service = service;
    this.ipc = ipc;
    this.app = app;
    this.dialog = dialog;
    this.windows = windows;
  }

  register() {
    const send = (state: ReturnType<UpdateOperations['getState']>) => {
      for (const window of this.windows.getAllWindows()) if (!window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send(channels.update.state, state);
    };
    this.service.on('state', send);
    this.unsubscribe = () => this.service.off('state', send);
    const requests: Handlers<'update'> = {
      [channels.update.getState]: () => this.service.getState(),
      [channels.update.check]: () => this.service.check({ force: true }),
      [channels.update.download]: () => this.service.download(),
      [channels.update.cancel]: () => this.service.cancel(),
      [channels.update.install]: async () => {
        const result = await this.service.install();
        setTimeout(() => this.app.quit(), 100);
        return result;
      },
      [channels.update.saveCopy]: async event => {
        try {
          return await this.service.saveCopy(async name => {
            const extension = path.extname(name);
            const downloadName = `${APP_DISPLAY_NAME}${extension.toLowerCase() === '.exe' ? '.exe' : '.AppImage'}`;
            const options = { title: 'Сохранить новую версию', defaultPath: path.join(this.app.getPath('downloads'), downloadName),
              filters: [{ name: 'Приложение', extensions: [path.extname(downloadName).slice(1)] }] };
            const parent = this.windows.fromWebContents(event.sender);
            const result = parent ? await this.dialog.showSaveDialog(parent, options) : await this.dialog.showSaveDialog(options);
            return result.canceled ? null : result.filePath;
          });
        } catch { throw new Error('Не удалось сохранить обновление. Выберите другую папку или скачайте файл заново.'); }
      },
    };
    this.unregister = registerIpcHandlers(this.ipc, requests);
    this.service.start();
  }

  async shutdown() { this.unregister?.(); this.unsubscribe?.(); await this.service.shutdown(); }
}
