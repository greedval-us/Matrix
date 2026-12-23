import type { ExportResult } from './exportTypes.ts';
import { exportGroups, NO_DATA_LABEL } from './exportGroups.ts';
import { alignResultRow, formatTextRow, resultColumns } from '../../../shared/utils/resultFields.ts';
import { CSV_BOM, encodeCsvCell, encodeCsvLine } from '../../../shared/utils/csv.ts';

const TXT_GROUP_SEPARATOR = '-----------------------\n\n';

export function buildTxtContent(data: ExportResult[]) {
  return exportGroups(data).map(group => {
    let text = `Источник: ${group.name}\n`;
    if (group.info) text += group.info + '\n';
    text += '\n';
    if (!group.data.length) return text + NO_DATA_LABEL + '\n\n';
    for (const fields of group.data) text += formatTextRow(fields);
    return text;
  }).join(TXT_GROUP_SEPARATOR);
}

export function buildCsvContent(data: ExportResult[], { quoteMetadata = false } = {}) {
  return CSV_BOM + exportGroups(data).map(group => {
    let csv = encodeCsvCell(`Источник: ${group.name}`, quoteMetadata) + '\n';
    if (group.info) csv += encodeCsvCell(group.info, quoteMetadata) + '\n';
    csv += '\n';
    if (!group.data.length) return csv + encodeCsvCell(NO_DATA_LABEL, true) + '\n';
    const columns = resultColumns(group.data);
    csv += encodeCsvLine(columns) + '\n';
    for (const fields of group.data) csv += encodeCsvLine(alignResultRow(columns, fields)) + '\n';
    return csv;
  }).join('\n');
}
