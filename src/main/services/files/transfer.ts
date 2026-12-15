import type { Dialog } from 'electron';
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
  dialog: Pick<Dialog, 'showSaveDialog'>;
  fileSystem: Pick<typeof fs, 'open' | 'rename' | 'unlink'>;
  createId(): string;
}
