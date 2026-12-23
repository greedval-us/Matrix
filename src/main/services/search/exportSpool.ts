import { CSV_BOM, encodeCsvCell, encodeCsvLine } from '../../../shared/utils/csv.ts';
import { alignResultRow, formatTextRow, nonEmptyResultFields, resultFieldLabel } from '../../../shared/utils/resultFields.ts';
import type { Rows, SpoolSummary } from './spoolProtocol';

interface SpoolReader {
  summary(): Promise<SpoolSummary>;
  columns(source: string): Promise<string[]>;
  read(source: string, start: number, limit: number): Promise<Rows>;
}

const PAGE_SIZE = 128;

export async function* exportSpool(format: 'csv' | 'txt', reader: SpoolReader) {
  const { sources, fieldLabels } = await reader.summary();
  const csv = format === 'csv';
  if (csv) yield CSV_BOM;
  for (const source of sources) {
    const title = `Источник: ${source.name}`;
    const columns = csv ? await reader.columns(source.source) : [];
    if (csv) {
      yield encodeCsvCell(title, true) + '\r\n';
      if (source.info) yield encodeCsvCell(source.info, true) + '\r\n';
      if (columns.length) yield encodeCsvLine(columns.map(key => resultFieldLabel(key, fieldLabels)), true) + '\r\n';
    } else {
      yield `${title}\n${source.info || ''}\n\n`;
    }
    for (let start = 0; start < source.recordCount; start += PAGE_SIZE) {
      const rows = await reader.read(source.source, start, Math.min(PAGE_SIZE, source.recordCount - start));
      let output = '';
      for (const row of rows) {
        const fields = nonEmptyResultFields(row);
        if (!fields.length) continue;
        output += csv ? encodeCsvLine(alignResultRow(columns, fields), true) + '\r\n' : formatTextRow(fields, fieldLabels);
      }
      if (output) yield output;
    }
    yield csv ? '\r\n' : '\n';
  }
}
