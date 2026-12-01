import * as XLSX from 'xlsx';
import { exportGroups, NO_DATA_LABEL } from './textExportContent.js';

const EXCEL_SHEET_NAME_LIMIT = 31;
const EXCEL_INVALID_SHEET_CHARACTERS = /[/\\?*[\]:]/g;

function uniqueSheetName(name, usedNames) {
  const baseName = name.replace(EXCEL_INVALID_SHEET_CHARACTERS, '_').substring(0, EXCEL_SHEET_NAME_LIMIT);
  let sheetName = baseName;
  let suffix = 1;
  while (usedNames.has(sheetName)) {
    const ending = '_' + suffix++;
    sheetName = baseName.substring(0, EXCEL_SHEET_NAME_LIMIT - ending.length) + ending;
  }
  usedNames.add(sheetName);
  return sheetName;
}

export function buildExcelWorkbook(data) {
  const workbook = XLSX.utils.book_new();
  const sheetNames = new Set();

  for (const group of exportGroups(data)) {
    const rows = group.data.map((fields) => {
      const row = {};
      if (Array.isArray(fields)) {
        fields.forEach(([key, value]) => { row[key] = value; });
      }
      return row;
    });
    const sheetName = uniqueSheetName(group.name || 'Sheet', sheetNames);
    const sheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ [NO_DATA_LABEL]: '' }]);
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName);
  }

  return workbook;
}
