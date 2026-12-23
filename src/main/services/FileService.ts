import type { FileData } from '../../shared/ipc/files';
import electron from "electron";
import fs from "node:fs/promises";
import path from "node:path";

const TEXT_FILTERS = Object.freeze([{ name: "Text", extensions: ["txt"] }]);

interface FileDialogs {
  showOpenDialog(options: Electron.OpenDialogOptions): Promise<Pick<Electron.OpenDialogReturnValue, 'canceled' | 'filePaths'>>;
  showSaveDialog(options: Electron.SaveDialogOptions): Promise<Pick<Electron.SaveDialogReturnValue, 'canceled' | 'filePath'>>;
}

interface FileServiceOptions {
  dialog?: FileDialogs;
  fileSystem?: Pick<typeof fs, 'readFile' | 'writeFile' | 'mkdir'>;
}

export class FileService {
  private readonly dialog: FileDialogs;
  private readonly fileSystem: NonNullable<FileServiceOptions['fileSystem']>;

  constructor({ dialog = electron.dialog, fileSystem = fs }: FileServiceOptions = {}) {
    this.dialog = dialog;
    this.fileSystem = fileSystem;
  }

  async chooseFile(options: Electron.OpenDialogOptions) {
    const { canceled, filePaths } = await this.dialog.showOpenDialog(options);
    return canceled ? null : filePaths[0] ?? null;
  }

  openFile() {
    return this.chooseFile({ properties: ["openFile"], filters: [{ name: "Text Files", extensions: ["txt"] }] });
  }

  openFolder() {
    return this.chooseFile({ properties: ["openDirectory"] });
  }

  async saveFile(defaultName = "newfile.txt", filters = TEXT_FILTERS) {
    const { canceled, filePath } = await this.dialog.showSaveDialog({
      defaultPath: defaultName,
      filters: [...filters],
    });
    return canceled ? null : filePath;
  }

  async readFile(filePath: string) {
    if (!filePath) return null;
    return await this.fileSystem.readFile(filePath, "utf8");
  }

  async writeFile(filePath: string, data: FileData, isBinary = false) {
    if (!filePath) return false;
    const directory = path.dirname(filePath);
    if (directory && directory !== path.parse(directory).root) {
      await this.fileSystem.mkdir(directory, { recursive: true });
    }
    const content = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
    if (isBinary) {
      const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content);
      await this.fileSystem.writeFile(filePath, buffer);
    } else await this.fileSystem.writeFile(filePath, content, "utf8");
    return true;
  }
}
