import { createPdfDocument } from './pdfDocument.js';
export { default as FileExporter } from './PdfExportServiceFS.js';
import { getExportFileName } from './exportFormats.js';

export default class PdfExportService {
  export(data) {
    createPdfDocument(data).download(getExportFileName('pdf'));
  }
}
