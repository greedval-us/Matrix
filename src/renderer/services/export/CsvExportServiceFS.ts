import type { ExportResult } from './exportTypes.ts';
import { buildCsvContent } from './textExportContent.ts';

export default class CsvExportServiceFS {
  /** Генерирует CSV-строку для сохранения на диск */
  export(data: ExportResult[]): string {
    return buildCsvContent(data);
  }
}
