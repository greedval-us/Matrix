import type { ExportResult } from './exportTypes.ts';
import { renderPdf } from './pdfRenderer.ts';
import { downloadContent } from './browserDownload.ts';
import { pdfFonts } from './pdfFonts.ts';
import { buildPdfDefinition } from './pdfLayout.ts';

export { buildPdfDefinition } from './pdfLayout.ts';

export async function createPdfDocument(data: ExportResult[]) {
  const definition = buildPdfDefinition(data);
  const files = await pdfFonts(definition.content.some((item) => item.italics));
  const bytes = renderPdf(definition, files);
  return {
    bytes,
    download(fileName: string) {
      downloadContent(bytes, fileName, 'application/pdf');
    },
    getBuffer(callback: (data: Uint8Array) => void) {
      callback(bytes);
    },
  };
}
