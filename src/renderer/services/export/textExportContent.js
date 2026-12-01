import { groupSearchResults } from '../../utils/searchResults.js';
import { nonEmptyResultFields } from '../../../shared/utils/resultFields.js';
import { encodeCsvCell } from '../../../shared/utils/csv.js';

export const NO_DATA_LABEL = 'Нет данных';
const CSV_BOM = '\uFEFF';
const TXT_GROUP_SEPARATOR = '-----------------------\n\n';

export function exportGroups(data) {
  return groupSearchResults(data).map(group => ({
    ...group,
    data: group.data.map(nonEmptyResultFields).filter(fields => fields.length),
  }));
}

export function buildTxtContent(data) {
  const grouped = exportGroups(data);
  let text = '';

  grouped.forEach((group, index) => {
    text += `Источник: ${group.name}\n`;
    if (group.info) text += `${group.info}\n`;
    text += '\n';

    if (group.data.length) {
      group.data.forEach((fields) => {
        if (!Array.isArray(fields)) return;
        fields.forEach(([key, value]) => {
          text += `${key} = ${value ?? ''}\n`;
        });
        text += '\n';
      });
    } else {
      text += `${NO_DATA_LABEL}\n\n`;
    }

    if (index < grouped.length - 1) text += TXT_GROUP_SEPARATOR;
  });

  return text;
}

export function buildCsvContent(data, { quoteMetadata = false } = {}) {
  const grouped = exportGroups(data);
  let csv = '';

  grouped.forEach((group, index) => {
    csv += encodeCsvCell(`Источник: ${group.name}`, quoteMetadata) + '\n';
    if (group.info) {
      csv += encodeCsvCell(group.info, quoteMetadata) + '\n';
    }
    csv += '\n';

    if (group.data.length) {
      const headerKeys = new Set();
      for (const fields of group.data) {
        for (const [key] of fields) headerKeys.add(key);
      }
      const headers = [...headerKeys];
      csv += headers.map(key => encodeCsvCell(key)).join(',') + '\n';
      group.data.forEach((fields) => {
        const row = Object.fromEntries(fields);
        // Look up original keys; escaped header text is only for the output line.
        csv += headers.map(key => encodeCsvCell(row[key])).join(',') + '\n';
      });
    } else {
      csv += `"${NO_DATA_LABEL}"\n`;
    }

    if (index < grouped.length - 1) csv += '\n';
  });

  return CSV_BOM + csv;
}
