import type { ExportResult } from './exportTypes.ts';
import * as XLSX from 'xlsx';
import { buildExcelWorkbook } from './excelWorkbook.ts';

export default class ExcelExportServiceFS {
  /** Генерирует Excel-файл и возвращает его как Uint8Array */
  export(data: ExportResult[]): Uint8Array {
    const arrayBuffer = XLSX.write(buildExcelWorkbook(data), {
      bookType: 'xlsx',
      type: 'array',
    });
    return new Uint8Array(arrayBuffer);
  }
}
