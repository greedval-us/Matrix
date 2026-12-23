import { readFile, mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { ResultParser } from '../../shared/utils/ResultParser.ts';
import { exportSpool } from './search/exportSpool.ts';
import type { SearchItem } from '../../shared/ipc/search';
import { decodeResult, type Method, type SpoolOperations, type WorkerResponse } from './search/spoolProtocol.ts';

async function loadWorkerUrl() {
  // ASAR files are readable by the main process. A data URL keeps the worker self-contained.
  const source = import.meta.url.endsWith('.ts')
    ? (await import('node:module')).stripTypeScriptTypes(await readFile(new URL('./searchResultSpoolWorker.ts', import.meta.url), 'utf8'))
    : await readFile(new URL('./searchResultSpoolWorker.js', import.meta.url));
  return new URL('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
}

let workerUrl: URL | undefined;

export class SearchResultSpool {
  readonly directory: string;
  readonly filename: string;
  private readonly requests = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>();
  private nextId = 0;
  private readonly parser = new ResultParser();
  private failure?: Error;
  private closing?: Promise<void>;
  readonly worker: Worker;

  static async create() {
    workerUrl ??= await loadWorkerUrl();
    const directory = await mkdtemp(path.join(tmpdir(), 'matrix-search-'));
    let spool: SearchResultSpool;
    try {
      spool = new SearchResultSpool(directory, workerUrl);
    } catch (error) {
      await rmdir(directory).catch(() => {});
      throw error;
    }
    try {
      spool.worker.on('message', ({ id, result, error }: WorkerResponse) => {
        const request = spool.requests.get(id);
        spool.requests.delete(id);
        if (error) request?.reject(new Error(error));
        else request?.resolve(result);
      });
      spool.worker.once('error', error => spool.fail(error));
      spool.worker.once('exit', () => spool.fail(new Error('Хранилище результатов закрыто')));
      await spool.summary();
      return spool;
    } catch (error) {
      await spool.close().catch(() => {});
      throw error;
    }
  }

  private constructor(directory: string, url: URL) {
    this.directory = directory;
    this.filename = path.join(directory, 'results.sqlite');
    this.worker = new Worker(url, { workerData: this.filename });
  }

  private fail(error: Error) {
    this.failure ??= error;
    for (const request of this.requests.values()) request.reject(this.failure);
    this.requests.clear();
  }

  private request<K extends Method>(method: K, ...args: Parameters<SpoolOperations[K]>): Promise<ReturnType<SpoolOperations[K]>> {
    if (this.failure) return Promise.reject(this.failure);
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      this.requests.set(id, {
        resolve(value) {
          try { resolve(decodeResult(method, value)); }
          catch (error) { reject(error); }
        },
        reject,
      });
      try { this.worker.postMessage({ id, method, args }); }
      catch (error) { this.requests.delete(id); reject(error); }
    });
  }

  append(items: SearchItem[]) {
    const entries = items.map(raw => this.parser.parse(raw));
    return this.request('append', entries);
  }

  summary() { return this.request('summary'); }

  async read(source: string, start: number, limit: number) {
    if (typeof source !== 'string' || !Number.isSafeInteger(start) || start < 0 ||
        !Number.isSafeInteger(limit) || limit < 1 || limit > 256) {
      throw new Error('Недопустимый диапазон результатов');
    }
    return this.request('read', source, start, limit);
  }

  export(format: 'csv' | 'txt') {
    return exportSpool(format, {
      summary: () => this.summary(),
      columns: source => this.request('columns', source),
      read: (source, start, limit) => this.read(source, start, limit),
    });
  }

  close() {
    this.closing ??= this.dispose();
    return this.closing;
  }

  async dispose() {
    this.fail(new Error('Хранилище результатов закрыто'));
    await this.worker.terminate();
    await unlink(this.filename).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await rmdir(this.directory);
  }
}
