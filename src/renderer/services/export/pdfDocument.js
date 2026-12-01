import pdfMake from 'pdfmake/build/pdfmake.js';
import pdfFonts from 'pdfmake/build/vfs_fonts.js';
import { exportGroups, NO_DATA_LABEL } from './textExportContent.js';

pdfMake.vfs = pdfFonts;
const PDF_FONT = 'Roboto';

export function buildPdfDefinition(data) {
  const grouped = exportGroups(data);
  const content = [];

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
    defaultStyle: { font: PDF_FONT },
    styles: {
      header: { fontSize: 16, bold: true, margin: [0, 0, 0, 6] },
      subheader: { fontSize: 10, color: 'gray' },
      recordBlock: { margin: [0, 0, 0, 10], fontSize: 10 },
    },
  };
}

export function createPdfDocument(data) {
  return pdfMake.createPdf(buildPdfDefinition(data));
}
