import type { FileService } from '../FileService.ts';
import type { Report } from './reportTypes';

export interface BatchOutput {
  folder: string;
  fileService: Pick<FileService, 'writeFile'>;
  buildDocument?: (report: Report) => Uint8Array | Promise<Uint8Array>;
  getFileName?: (report: Report) => string;
}

// Resolve the DOCX module only for a batch that actually produces a document.
export function createBatchReportWriter({ folder, fileService, buildDocument, getFileName }: BatchOutput) {
  return async (report: Report, sequence: number) => {
    if (!buildDocument || !getFileName) {
      const exporter = await import('./reportExport.ts');
      buildDocument ??= exporter.buildReportDocx;
      getFileName ??= exporter.getReportFileName;
    }
    const prefix = report.complete ? '' : 'частичный-';
    const name = `${sequence}-${prefix}${getFileName(report)}`;
    await fileService.writeFile(await buildDocument(report), `${folder}/${name}`);
    return name;
  };
}
