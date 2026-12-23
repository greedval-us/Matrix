import type { ExportResult } from './exportTypes.ts';
import { buildTxtContent } from './textExportContent.ts';
export { default as FileExporter } from './TxtExportServiceFS.ts';
import { downloadContent } from './browserDownload.ts';
import { getExportFileName } from './exportFormats.ts';

export default class TxtExportService {
  export(data: ExportResult[]) {
    downloadContent(buildTxtContent(data), getExportFileName('txt'), 'text/plain;charset=utf-8');
  }
}
