import { DatabaseSync } from 'node:sqlite';
import { parentPort, workerData } from 'node:worker_threads';
import type { SpoolOperations, WorkerRequest, SourceSummary, SpoolSummary } from './search/spoolProtocol';

if (typeof workerData !== 'string') throw new Error('Missing search database path');
const database = new DatabaseSync(workerData);
database.exec(`
  PRAGMA journal_mode = MEMORY;
  PRAGMA synchronous = OFF;
  PRAGMA cache_size = -8192;
  CREATE TABLE results (
    source TEXT NOT NULL,
    position INTEGER NOT NULL,
    fields TEXT NOT NULL,
    PRIMARY KEY (source, position)
  ) WITHOUT ROWID;
`);
const insert = database.prepare('INSERT INTO results VALUES (?, ?, ?)');
const select = database.prepare(`
  SELECT fields FROM results WHERE source = ? AND position >= ? ORDER BY position LIMIT ?
`);

type Entry = Parameters<SpoolOperations['append']>[0][number];
type SourceUpdate = { source: SourceSummary; names: Set<string> };

interface SpoolIndex {
  sources: Map<string, SourceSummary>;
  columns: Map<string, Set<string>>;
  totals: Omit<SpoolSummary, 'sources'>;
}
type WriteRow = (source: string, position: number, fields: [string, string][]) => void;

const index: SpoolIndex = {
  sources: new Map(), columns: new Map(),
  totals: { recordCount: 0, fieldLabels: {}, suggestions: [] },
};
const writeRow: WriteRow = (source, position, fields) => insert.run(source, position, JSON.stringify(fields));

// Keep changes private to a batch until SQLite confirms the rows. Copy only touched sources.
class PendingBatch {
  private readonly updates = new Map<string, SourceUpdate>();
  private readonly index: SpoolIndex;
  private readonly next: SpoolIndex['totals'];
  private readonly write: WriteRow;

  constructor(index: SpoolIndex, write: WriteRow) {
    this.index = index;
    this.next = { ...index.totals };
    this.write = write;
  }

  private sourceFor(key: string) {
    const existing = this.updates.get(key);
    if (existing) return existing;
    const current = this.index.sources.get(key) ?? { source: key, name: key, recordCount: 0 };
    const update = { source: { ...current }, names: new Set<string>() };
    this.updates.set(key, update);
    return update;
  }

  add(item: Entry) {
    if (item.type === 'object_add_search') {
      this.next.suggestions = item.fields;
      return;
    }
    if (item.type !== 'object_data' && item.type !== 'object_data_base') return;
    const key = item.source || 'unknown';
    const { source, names } = this.sourceFor(key);
    if (item.type === 'object_data_base') {
      const { fieldLabels, ...metadata } = item;
      if (fieldLabels) this.next.fieldLabels = fieldLabels;
      Object.assign(source, metadata, { source: key, name: metadata.name || key });
      return;
    }
    this.write(key, source.recordCount, item.fields);
    for (const [name, value] of item.fields) if (value.trim()) names.add(name);
    source.recordCount++;
    this.next.recordCount++;
  }

  publish() {
    const { sources, columns, totals } = this.index;
    for (const [key, { source, names }] of this.updates) {
      sources.set(key, source);
      const existing = columns.get(key);
      if (existing) for (const name of names) existing.add(name);
      else columns.set(key, names);
    }
    Object.assign(totals, this.next);
  }
}

function append(entries: Entry[]) {
  const batch = new PendingBatch(index, writeRow);
  database.exec('BEGIN');
  try {
    for (const item of entries) batch.add(item);
    database.exec('COMMIT');
  } catch (error) {
    if (database.isTransaction) database.exec('ROLLBACK');
    if (error instanceof Error && 'errcode' in error && error.errcode === 13) throw new Error('На диске закончилось место для результатов поиска');
    throw error;
  }
  batch.publish();
}

// The worker runs from a standalone data URL. Validate decoded rows once in spoolProtocol
// before resolving the main-process request, just like all other untrusted worker replies.
function readFields(raw: unknown): unknown {
  if (typeof raw !== 'string') throw new Error('Missing result fields');
  return JSON.parse(raw);
}

function execute({ method, args }: WorkerRequest): unknown {
  switch (method) {
    case 'append': return append(...args);
    case 'summary': return { ...index.totals, sources: [...index.sources.values()] } satisfies SpoolSummary;
    case 'read': return select.all(...args).map(row => readFields(row.fields));
    case 'columns': return [...(index.columns.get(args[0]) ?? [])];
  }
}

const port = parentPort;
if (!port) throw new Error('Missing worker port');
port.on('message', (request: WorkerRequest) => {
  const { id } = request;
  try { port.postMessage({ id, result: execute(request) }); }
  catch (error) { port.postMessage({ id, error: error instanceof Error ? error.message : String(error) }); }
});
