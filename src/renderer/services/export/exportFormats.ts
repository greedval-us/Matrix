import type { ExportResult } from './exportTypes.ts';
export const EXPORT_FORMATS = Object.freeze([
  Object.freeze({ id: 'txt', label: 'TXT', extension: 'txt', fsFormat: 'txtFs' }),
  Object.freeze({ id: 'pdf', label: 'PDF', extension: 'pdf', fsFormat: 'pdfFs' }),
  Object.freeze({ id: 'csv', label: 'CSV', extension: 'csv', fsFormat: 'csvFs' }),
  Object.freeze({ id: 'excel', label: 'Excel', extension: 'xlsx', fsFormat: 'excelFs' }),
]);

export type ExportFormat = (typeof EXPORT_FORMATS)[number]['id'];
export type FileFormat = (typeof EXPORT_FORMATS)[number]['fsFormat'];

const loaders = {
  txt: () => import('./txtExportService.ts'),
  pdf: () => import('./pdfExportService.ts'),
  csv: () => import('./csvExportService.ts'),
  excel: () => import('./excelExportService.ts'),
};

const DEFAULT_EXPORT_NAME = 'результат';

export function getExportFormat(id: string) {
  const format = EXPORT_FORMATS.find((candidate) => candidate.id === id);
  if (!format) throw new Error(`Export format "${id}" is not supported`);
  return format;
}

export function getExportFileName(id: ExportFormat) {
  return `${DEFAULT_EXPORT_NAME}.${getExportFormat(id).extension}`;
}

export function exportSearchResults(
  data: ExportResult[],
  format: FileFormat,
): Promise<Uint8Array | string>;
export function exportSearchResults(data: ExportResult[], format: ExportFormat): Promise<void>;
export async function exportSearchResults(
  data: ExportResult[],
  format: ExportFormat | FileFormat,
): Promise<void | string | Uint8Array> {
  const descriptor = EXPORT_FORMATS.find(
    ({ id, fsFormat }) => id === format || fsFormat === format,
  );
  if (!descriptor) throw new Error(`Export format "${format}" is not supported`);
  const adapters = await loaders[descriptor.id]();
  const Exporter = format === descriptor.fsFormat ? adapters.FileExporter : adapters.default;
  return new Exporter().export(data);
}
