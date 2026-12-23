import type { ReportDocument } from './reportData';
import { CFB } from 'xlsx/xlsx.mjs';
import { documentBody } from './docx/reportDocument.ts';
import { packageParts } from './docx/wordPackage.ts';

export { getReportFileName } from './docx/reportDocument.ts';

/** Create an editable Word document. */
export function buildReportDocx(report: ReportDocument | null) {
  if (!report || typeof report !== 'object' || Array.isArray(report))
    throw new TypeError('Не переданы данные отчёта.');
  const archive = CFB.utils.cfb_new();
  const encoder = new TextEncoder();
  const parts = packageParts(documentBody(report), report.createdAt);
  for (const [path, content] of Object.entries(parts)) {
    CFB.utils.cfb_add(archive, path, encoder.encode(content));
  }
  return new Uint8Array(CFB.write(archive, { fileType: 'zip', type: 'array', compression: true }));
}
