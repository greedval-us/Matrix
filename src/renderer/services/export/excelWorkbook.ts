import type { ExportResult } from './exportTypes.ts';
import { alignResultRow, resultColumns } from '../../../shared/utils/resultFields.ts';
import * as XLSX from 'xlsx';
import { exportGroups, NO_DATA_LABEL } from './exportGroups.ts';

const EXCEL_SHEET_NAME_LIMIT = 31;
const EXCEL_INVALID_SHEET_CHARACTERS = /[/\\?*[\]:]/g;

function uniqueSheetName(name: string, usedNames: Set<string>) {
  const baseName = name
    .replace(EXCEL_INVALID_SHEET_CHARACTERS, '_')
    .substring(0, EXCEL_SHEET_NAME_LIMIT);
  let sheetName = baseName;
  let suffix = 1;
  while (usedNames.has(sheetName)) {
    const ending = '_' + suffix++;
    sheetName = baseName.substring(0, EXCEL_SHEET_NAME_LIMIT - ending.length) + ending;
  }
  usedNames.add(sheetName);
  return sheetName;
}

export function buildExcelWorkbook(data: ExportResult[]) {
  const workbook = XLSX.utils.book_new();
  const sheetNames = new Set<string>();

  for (const group of exportGroups(data)) {
    const columns = resultColumns(group.data);
    const table = columns.length
      ? [columns, ...group.data.map(fields => alignResultRow(columns, fields))]
      : [[NO_DATA_LABEL], ['']];
    const sheetName = uniqueSheetName(group.name || 'Sheet', sheetNames);
    const sheet = XLSX.utils.aoa_to_sheet(table);
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  }

  return workbook;
}
