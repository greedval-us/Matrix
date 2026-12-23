import type { ExportResult } from './exportTypes.ts';
import { buildCsvContent } from './textExportContent.ts';
export { default as FileExporter } from './CsvExportServiceFS.ts';
import { downloadContent } from './browserDownload.ts';
import { getExportFileName } from './exportFormats.ts';

export default class CsvExportService {
  export(data: ExportResult[]) {
    downloadContent(
      buildCsvContent(data, { quoteMetadata: true }),
      getExportFileName('csv'),
      'text/csv;charset=utf-8',
    );
  }
}
