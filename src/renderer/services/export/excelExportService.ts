import type { ExportResult } from './exportTypes.ts';
import * as XLSX from 'xlsx';
import { buildExcelWorkbook } from './excelWorkbook.ts';
export { default as FileExporter } from './ExcelExportServiceFS.ts';
import { getExportFileName } from './exportFormats.ts';

export default class ExcelExportService {
  export(data: ExportResult[]) {
    XLSX.writeFile(buildExcelWorkbook(data), getExportFileName('excel'));
  }
}
