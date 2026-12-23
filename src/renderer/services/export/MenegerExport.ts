import type { ExportResult } from './exportTypes.ts';
import PdfExportService from './pdfExportService.ts';
import PdfExportServiceFS from './PdfExportServiceFS.ts';
import ExcelExportService from './excelExportService.ts';
import ExcelExportServiceFS from './ExcelExportServiceFS.ts';
import TxtExportService from './txtExportService.ts';
import TxtExportServiceFS from './TxtExportServiceFS.ts';
import CsvExportService from './csvExportService.ts';
import CsvExportServiceFS from './CsvExportServiceFS.ts';
import { EXPORT_FORMATS } from './exportFormats.ts';

const EXPORTER_CLASSES = {
  pdf: [PdfExportService, PdfExportServiceFS],
  excel: [ExcelExportService, ExcelExportServiceFS],
  txt: [TxtExportService, TxtExportServiceFS],
  csv: [CsvExportService, CsvExportServiceFS],
} as const;

interface Exporter {
  export(
    data: ExportResult[],
    fullPath?: string,
    fileName?: string,
  ): string | Uint8Array | Promise<Uint8Array | void> | void;
}

export default class ManagerExport {
  private readonly exporters: Record<string, Exporter> = {};

  constructor() {
    for (const { id, fsFormat } of EXPORT_FORMATS) {
      const [BrowserExporter, FileExporter] = EXPORTER_CLASSES[id];
      this.exporters[id] = new BrowserExporter();
      this.exporters[fsFormat] = new FileExporter();
    }
  }

  get supportedFormats() {
    return Object.keys(this.exporters);
  }

  /** Универсальный вызов */
  export(
    data: ExportResult[],
    format: string,
    fullPath?: string,
    fileName?: string,
  ): string | Uint8Array | Promise<Uint8Array | void> | void {
    const exporter = this.exporters[format];
    if (!exporter || !Object.hasOwn(this.exporters, format)) {
      throw new Error(`Export format "${format}" is not supported`);
    }

    return exporter.export(data, fullPath, fileName);
  }
}
