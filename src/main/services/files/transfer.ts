import type { Writable } from 'node:stream';
import type * as fs from 'node:fs/promises';

export interface Download {
  name: string;
  stream: AsyncIterable<Uint8Array | string> & {
    destroy?(): void;
    return?(): Promise<unknown>;
    on?(event: 'error', listener: (error: Error) => void): void;
    removeListener?(event: 'error', listener: (error: Error) => void): void;
  };
}

export interface SaveOptions {
  dialog: {
    showSaveDialog(options: Electron.SaveDialogOptions): Promise<{ canceled: boolean; filePath?: string }>;
  };
  fileSystem: Pick<typeof fs, 'rename' | 'unlink'> & {
    open(path: string, flags: 'wx'): Promise<{ createWriteStream(): Writable; close(): Promise<void> }>;
  };
  createId(): string;
}
