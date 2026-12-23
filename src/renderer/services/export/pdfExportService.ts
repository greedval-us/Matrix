import type { ExportResult } from './exportTypes.ts';
import { createPdfDocument } from './pdfDocument.ts';
export { default as FileExporter } from './PdfExportServiceFS.ts';
import { getExportFileName } from './exportFormats.ts';

export default class PdfExportService {
  async export(data: ExportResult[]) {
    const document = await createPdfDocument(data);
    document.download(getExportFileName('pdf'));
  }
}
