import { APP_DISPLAY_NAME } from '../../../../shared/constants/appDisplayName.js';
import { paragraph, textRun, xml } from './wordMarkup.ts';

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const WORD_NAMESPACE = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const RELATIONSHIP_NAMESPACE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE_RELATIONSHIP_NAMESPACE = 'http://schemas.openxmlformats.org/package/2006/relationships';
const BODY_FONT = 'Arial';

function stylesXml() {
  const style = (id: string, name: string, properties: string, size: number, bold = false) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr>${properties}</w:pPr><w:rPr>${bold ? '<w:b/>' : ''}<w:color w:val="000000"/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  const styles = [
    style('Title', 'Title', '<w:keepNext/><w:spacing w:before="0" w:after="180"/>', 46, true),
    style('Subtitle', 'Subtitle', '<w:spacing w:after="240"/>', 20),
    style('Heading1', 'heading 1', '<w:keepNext/><w:keepLines/><w:spacing w:before="300" w:after="140"/><w:outlineLvl w:val="0"/>', 30, true),
    style('Note', 'Note', '<w:spacing w:after="140" w:line="260" w:lineRule="auto"/>', 20),
    style('TableText', 'Table Text', '<w:spacing w:after="40" w:line="260" w:lineRule="auto"/>', 21),
    style('TableGap', 'Table Gap', '<w:spacing w:after="100" w:line="80" w:lineRule="exact"/>', 4),
    style('Header', 'Header', '<w:spacing w:after="0"/>', 18),
    style('Footer', 'Footer', '<w:spacing w:after="0"/><w:jc w:val="right"/>', 18),
  ];
  return `${XML_HEADER}<w:styles xmlns:w="${WORD_NAMESPACE}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${BODY_FONT}" w:hAnsi="${BODY_FONT}" w:cs="${BODY_FONT}"/><w:color w:val="000000"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:widowControl/><w:wordWrap w:val="0"/><w:spacing w:after="140" w:line="280" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${styles.join('')}</w:styles>`;
}

export function packageParts(body: string, createdAt: string) {
  const parsedDate = new Date(createdAt);
  const timestamp = Number.isFinite(parsedDate.getTime()) ? parsedDate.toISOString() : '2000-01-01T00:00:00.000Z';
  const relationships = (items: [string, string, string][]) => `${XML_HEADER}<Relationships xmlns="${PACKAGE_RELATIONSHIP_NAMESPACE}">${items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`).join('')}</Relationships>`;
  return {
    '[Content_Types].xml': `${XML_HEADER}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/><Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>`,
    '_rels/.rels': relationships([
      ['rId1', `${RELATIONSHIP_NAMESPACE}/officeDocument`, 'word/document.xml'],
      ['rId2', 'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties', 'docProps/core.xml'],
      ['rId3', `${RELATIONSHIP_NAMESPACE}/extended-properties`, 'docProps/app.xml'],
    ]),
    'docProps/core.xml': `${XML_HEADER}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>Отчёт по результатам поиска</dc:title><dc:creator>${xml(APP_DISPLAY_NAME)}</dc:creator><cp:lastModifiedBy>${xml(APP_DISPLAY_NAME)}</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:modified></cp:coreProperties>`,
    'docProps/app.xml': `${XML_HEADER}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>${xml(APP_DISPLAY_NAME)}</Application></Properties>`,
    'word/document.xml': `${XML_HEADER}<w:document xmlns:w="${WORD_NAMESPACE}" xmlns:r="${RELATIONSHIP_NAMESPACE}"><w:body>${body}</w:body></w:document>`,
    'word/styles.xml': stylesXml(),
    'word/settings.xml': `${XML_HEADER}<w:settings xmlns:w="${WORD_NAMESPACE}"><w:defaultTabStop w:val="720"/><w:updateFields w:val="true"/></w:settings>`,
    'word/_rels/document.xml.rels': relationships([
      ['rIdStyles', `${RELATIONSHIP_NAMESPACE}/styles`, 'styles.xml'],
      ['rIdSettings', `${RELATIONSHIP_NAMESPACE}/settings`, 'settings.xml'],
      ['rIdHeader', `${RELATIONSHIP_NAMESPACE}/header`, 'header1.xml'],
      ['rIdFooter', `${RELATIONSHIP_NAMESPACE}/footer`, 'footer1.xml'],
    ]),
    'word/header1.xml': `${XML_HEADER}<w:hdr xmlns:w="${WORD_NAMESPACE}">${paragraph(`${APP_DISPLAY_NAME}     Отчёт по результатам поиска`, { style: 'Header' })}</w:hdr>`,
    'word/footer1.xml': `${XML_HEADER}<w:ftr xmlns:w="${WORD_NAMESPACE}"><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr>${textRun('Страница ')}<w:fldSimple w:instr="PAGE">${textRun('1')}</w:fldSimple>${textRun(' из ')}<w:fldSimple w:instr="NUMPAGES">${textRun('1')}</w:fldSimple></w:p></w:ftr>`,
  };
}
