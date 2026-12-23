import type { ExportResult } from './exportTypes.ts';
import { createPdfDocument } from './pdfDocument.ts';

export default class PdfExportServiceFS {
  /** Генерирует PDF-документ и возвращает его в виде Uint8Array */
  async export(data: ExportResult[]): Promise<Uint8Array> {
    return (await createPdfDocument(data)).bytes;
  }
}
