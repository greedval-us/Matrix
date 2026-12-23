import { jsPDF } from 'jspdf';
import type { PdfBlock, PdfDefinition } from './pdfLayout.ts';

const PAGE_MARGIN = 40;
const LINE_HEIGHT = 1.2;

function binaryString(bytes: Uint8Array) {
  let result = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    result += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return result;
}

function isLines(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((line) => typeof line === 'string');
}

class PdfPageWriter {
  private readonly document: jsPDF;
  private readonly definition: PdfDefinition;
  private cursor = PAGE_MARGIN;

  constructor(document: jsPDF, definition: PdfDefinition) {
    this.document = document;
    this.definition = definition;
  }

  write(block: PdfBlock) {
    const style = block.style ? this.definition.styles[block.style] : {};
    const [left, top, right, bottom] = block.margin ?? style.margin ?? [0, 0, 0, 0];
    this.cursor += top;
    const size = block.fontSize ?? style.fontSize ?? 12;
    const face = block.italics || style.italics ? 'Italic' : style.bold ? 'Medium' : 'Regular';
    const font = this.definition.defaultStyle.font + '-' + face;
    this.document.setFont(font, 'normal').setFontSize(size);
    this.document.setTextColor(style.color === 'gray' ? 128 : 0);

    const paragraphs = 'stack' in block ? block.stack : [{ text: block.text }];
    for (const paragraph of paragraphs) {
      const [x, before, inset, after] = paragraph.margin ?? [0, 0, 0, 0];
      this.cursor += before;
      const width = this.document.internal.pageSize.getWidth() - 2 * PAGE_MARGIN - left - right - x - inset;
      this.writeText(paragraph.text, PAGE_MARGIN + left + x, width, size);
      this.cursor += after;
    }
    this.cursor += bottom;
  }

  private writeText(text: string, x: number, width: number, size: number) {
    if (!text) return;
    const lines: unknown = this.document.splitTextToSize(text, width);
    if (!isLines(lines)) throw new Error('Invalid PDF text layout');
    const lineHeight = LINE_HEIGHT * size;
    const pageBottom = this.document.internal.pageSize.getHeight() - PAGE_MARGIN;
    for (const line of lines) {
      if (this.cursor + lineHeight > pageBottom) {
        this.document.addPage();
        this.cursor = PAGE_MARGIN;
      }
      if (line) this.document.text(line, x, this.cursor + size);
      this.cursor += lineHeight;
    }
  }
}

export function renderPdf(definition: PdfDefinition, files: Record<string, Uint8Array>) {
  const document = new jsPDF({ unit: 'pt', format: 'a4', compress: true, putOnlyUsedFonts: true });
  for (const [name, bytes] of Object.entries(files)) {
    document.addFileToVFS(name, binaryString(bytes));
    document.addFont(name, name.replace(/\.ttf$/, ''), 'normal', 'Identity-H');
  }
  const writer = new PdfPageWriter(document, definition);
  for (const block of definition.content) writer.write(block);
  return new Uint8Array(document.output('arraybuffer'));
}
