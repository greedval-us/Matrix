import type { ExportResult } from './exportTypes.ts';
import { exportGroups, NO_DATA_LABEL } from './exportGroups.ts';

interface TextStyle {
  fontSize?: number;
  bold?: boolean;
  italics?: boolean;
  color?: 'gray';
  margin?: [number, number, number, number];
}

type StyleName = 'header' | 'subheader' | 'recordBlock';
export type PdfBlock = TextStyle & { style?: StyleName } & (
  | { text: string }
  | { stack: (TextStyle & { text: string })[] }
);

export interface PdfDefinition {
  content: PdfBlock[];
  defaultStyle: { font: 'Roboto' };
  styles: Record<StyleName, TextStyle>;
}

export function buildPdfDefinition(data: ExportResult[]): PdfDefinition {
  const grouped = exportGroups(data);
  const content: PdfDefinition['content'] = [];

  grouped.forEach((group, index) => {
    content.push(
      { text: `Источник: ${group.name}`, style: 'header' },
      { text: group.info || '', style: 'subheader', margin: [0, 0, 0, 10] },
    );

    if (group.data.length) {
      group.data.forEach((fields) => {
        if (!Array.isArray(fields)) return;
        content.push({
          stack: fields.map(([key, value]) => ({
            text: `${key}: ${value ?? ''}`,
            margin: [0, 0, 0, 2],
          })),
          margin: [0, 0, 0, 10],
          style: 'recordBlock',
        });
      });
    } else {
      content.push({ text: NO_DATA_LABEL, italics: true, margin: [0, 0, 0, 15] });
    }

    if (index < grouped.length - 1) content.push({ text: '', margin: [0, 0, 0, 10] });
  });

  return {
    content,
    defaultStyle: { font: 'Roboto' },
    styles: {
      header: { fontSize: 16, bold: true, margin: [0, 0, 0, 6] },
      subheader: { fontSize: 10, color: 'gray' },
      recordBlock: { margin: [0, 0, 0, 10], fontSize: 10 },
    },
  };
}
