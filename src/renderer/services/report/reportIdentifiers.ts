import { extractReportIdentifiers, reportIdentifierKey } from '../../../shared/utils/reportIdentifiers.js';
import type { Report, ReportSeed } from './reportTypes';

type Identifier = Report['identifiers'][number];

// Insertion order is the traversal order. Each normalized value enters the queue once.
export class ReportIdentifiers {
  private readonly entries = new Map<string, Identifier>();
  private readonly queue: ReportSeed[] = [];
  private cursor = 0;

  constructor(seed: ReportSeed) {
    for (const [field, value] of Object.entries(seed)) this.add(field, value);
  }

  get size() { return this.entries.size; }
  get pending() { return this.queue.length - this.cursor; }
  snapshot() { return [...this.entries.values()]; }

  next() {
    const query = this.queue[this.cursor];
    if (query) this.cursor++;
    return query;
  }

  discover(key: string, raw: string, source?: string) {
    for (const { field, value } of extractReportIdentifiers(key, raw)) this.add(field, value, source);
  }

  private add(field: string, value: string, source?: string) {
    const key = reportIdentifierKey(field, value);
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { field, value, sources: [] };
      this.entries.set(key, entry);
      this.queue.push({ [field]: value });
    }
    if (source && !entry.sources.includes(source)) entry.sources.push(source);
  }
}
