export const PAGE = Object.freeze({ width: 11906, height: 16838, margin: 1134, contentWidth: 9638 });
const TABLE_BORDER_COLOR = 'D9D9D9';
const TABLE_HEADER_FILL = 'E9EDF1';
const TABLE_ALTERNATE_FILL = 'F7F8FA';
const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

// XML 1.0 cannot represent some source characters. Keep their visible escape
// sequences in the report instead of silently discarding original data.
export function xml(value: unknown) {
  return Array.from(String(value ?? ''), (character) => {
    const code = character.codePointAt(0) ?? 0;
    if ((code < 32 && ![9, 10, 13].includes(code)) || (code >= 0xD800 && code <= 0xDFFF)
      || code === 0xFFFE || code === 0xFFFF) {
      return `\\u${code.toString(16).padStart(4, '0')}`;
    }
    return entities[character] ?? character;
  }).join('');
}

export function textRun(text: string, { bold = false, color = '000000' } = {}) {
  const properties = `<w:rPr>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/></w:rPr>`;
  const contents = String(text ?? '').replace(/\r\n?/g, '\n').split(/([\n\t])/).map((part) => {
    if (part === '\n') return '<w:br/>';
    if (part === '\t') return '<w:tab/>';
    return `<w:t xml:space="preserve">${xml(part)}</w:t>`;
  }).join('');
  return `<w:r>${properties}${contents}</w:r>`;
}

export function paragraph(text: string, { style = 'Normal', keepNext = false, bold = false, alignment = 'left' } = {}) {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/>${keepNext ? '<w:keepNext/>' : ''}<w:jc w:val="${alignment}"/></w:pPr>${textRun(text, { bold })}</w:p>`;
}

function fieldParagraph(key: string, value: string) {
  return `<w:p><w:pPr><w:pStyle w:val="TableText"/><w:jc w:val="left"/></w:pPr>${textRun(`${key}: `, { bold: true })}${textRun(value)}</w:p>`;
}

export function heading(text: string) {
  return paragraph(text, { style: 'Heading1', keepNext: true });
}

// Only code that constructs a cell can add rich paragraphs. Source values stay plain text.
export class FieldsCell {
  readonly fields: readonly [string, string][];
  readonly title: string;

  constructor(fields: readonly [string, string][], title = '') {
    this.fields = fields;
    this.title = title;
  }

  render() {
    const header = this.title ? paragraph(this.title, { style: 'TableText', bold: true }) : '';
    return header + this.fields.map(([key, value]) => fieldParagraph(key, value)).join('');
  }
}

type Row = (string | FieldsCell)[];

export function table(headers: string[], rows: Row[], widths: number[]) {
  const border = `<w:top w:val="single" w:sz="4" w:color="${TABLE_BORDER_COLOR}"/><w:left w:val="single" w:sz="4" w:color="${TABLE_BORDER_COLOR}"/><w:bottom w:val="single" w:sz="4" w:color="${TABLE_BORDER_COLOR}"/><w:right w:val="single" w:sz="4" w:color="${TABLE_BORDER_COLOR}"/><w:insideH w:val="single" w:sz="4" w:color="${TABLE_BORDER_COLOR}"/><w:insideV w:val="single" w:sz="4" w:color="${TABLE_BORDER_COLOR}"/>`;
  const properties = `<w:tblPr><w:tblW w:w="${PAGE.contentWidth}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="100" w:type="dxa"/><w:left w:w="130" w:type="dxa"/><w:bottom w:w="100" w:type="dxa"/><w:right w:w="130" w:type="dxa"/></w:tblCellMar></w:tblPr>`;
  const rowXml = (values: Row, index: number, isHeader = false) => {
    const shading = isHeader ? TABLE_HEADER_FILL : index % 2 ? TABLE_ALTERNATE_FILL : 'FFFFFF';
    const cells = values.map((value, column) => {
      const content = value instanceof FieldsCell
        ? value.render()
        : paragraph(value, { style: 'TableText', bold: isHeader, keepNext: isHeader });
      return `<w:tc><w:tcPr><w:tcW w:w="${widths[column]}" w:type="dxa"/><w:shd w:val="clear" w:fill="${shading}"/><w:vAlign w:val="top"/></w:tcPr>${content}</w:tc>`;
    }).join('');
    return `<w:tr>${isHeader ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : ''}${cells}</w:tr>`;
  };
  return `<w:tbl>${properties}<w:tblGrid>${widths.map((width) => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>${rowXml(headers, 0, true)}${rows.map((row, index) => rowXml(row, index)).join('')}</w:tbl>${paragraph('', { style: 'TableGap' })}`;
}
