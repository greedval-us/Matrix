import type { ExportResult } from './exportTypes.ts';
import { buildTxtContent } from './textExportContent.ts';

export default class TxtExportServiceFS {
  /** Генерирует текст для сохранения во внешний файл */
  export(data: ExportResult[]): string {
    return buildTxtContent(data);
  }
}
