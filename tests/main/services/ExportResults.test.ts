import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { ExportResult } from '../../../src/renderer/services/export/exportTypes.ts';
import * as XLSX from 'xlsx';
import { readFile } from 'node:fs/promises';
import { pdfFonts } from '../../../src/renderer/services/export/pdfFonts.ts';
import TxtExportServiceFS from '../../../src/renderer/services/export/TxtExportServiceFS.ts';
import CsvExportServiceFS from '../../../src/renderer/services/export/CsvExportServiceFS.ts';
import ExcelExportServiceFS from '../../../src/renderer/services/export/ExcelExportServiceFS.ts';
import PdfExportServiceFS from '../../../src/renderer/services/export/PdfExportServiceFS.ts';
import CsvExportService from '../../../src/renderer/services/export/csvExportService.ts';
import TxtExportService from '../../../src/renderer/services/export/txtExportService.ts';
import ManagerExport from '../../../src/renderer/services/export/MenegerExport.ts';
import { buildCsvContent, buildPdfDefinition, buildTxtContent } from '../../../src/renderer/services/export/exportContent.ts';
import { EXPORT_FORMATS, exportSearchResults, getExportFormat } from '../../../src/renderer/services/export/exportFormats.ts';

function worksheet(workbook: XLSX.WorkBook, name = workbook.SheetNames[0]) {
  assert.ok(name, 'Expected a worksheet name');
  const sheet = workbook.Sheets[name];
  assert.ok(sheet, 'Missing worksheet ' + name);
  return sheet;
}

function captureDownload(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const downloads: Blob[] = [];
  const revoked: string[] = [];
  const link = { download: '', href: '', click() {} };
  const links: typeof link[] = [];
  const document = {
    createElement: () => link,
    body: {
      appendChild(element: typeof link) { links.push(element); },
      removeChild(element: typeof link) { links.splice(links.indexOf(element), 1); },
    },
  };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  t.mock.method(URL, 'createObjectURL', (blob: Blob) => {
    downloads.push(blob);
    return 'blob:export-test';
  });
  t.mock.method(URL, 'revokeObjectURL', (url: string) => revoked.push(url));
  t.after(() => {
    t.mock.timers.tick(0);
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  function downloadedFile() {
    assert.equal(downloads.length, 1);
    const [file] = downloads;
    assert.ok(file);
    return file;
  }
  return { downloadedFile, link, revoked, links, finishDownload: () => t.mock.timers.tick(0) };
}

const data: ExportResult[] = [
  {
    type: 'object_data',
    source: 'records',
    fields: [
      ['fio', 'Тестовая запись'],
      ['mail', 'sample@example.test'],
    ],
  },
];

test('TXT and CSV include records even when the server sends no source metadata', () => {
  const txt = new TxtExportServiceFS().export(data);
  const csv = new CsvExportServiceFS().export(data);

  assert.ok(txt.includes('Источник: records'));
  assert.ok(txt.includes('Тестовая запись'));
  assert.ok(csv.includes('Тестовая запись'));
  assert.ok(csv.includes('sample@example.test'));
});

test('Excel preserves every record without source metadata', () => {
  const binary = new ExcelExportServiceFS().export(data);
  const workbook = XLSX.read(binary, { type: 'array' });

  assert.deepEqual(XLSX.utils.sheet_to_json(worksheet(workbook, 'records')), [
    { fio: 'Тестовая запись', mail: 'sample@example.test' },
  ]);
});

test('PDF export produces a PDF buffer with the bundled font configuration', async () => {
  const binary = await new PdfExportServiceFS().export(data);

  assert.ok(binary.byteLength > 1000);
  assert.equal(Buffer.from(binary).subarray(0, 5).toString(), '%PDF-');
});

test('PDF loads only the required font faces and preserves all original glyphs', async () => {
  const normal = await pdfFonts(false);
  const all = await pdfFonts(true);
  assert.deepEqual(Object.keys(normal).sort(), ['Roboto-Medium.ttf', 'Roboto-Regular.ttf']);
  assert.deepEqual(Object.keys(all).sort(), ['Roboto-Italic.ttf', 'Roboto-Medium.ttf', 'Roboto-Regular.ttf']);
  for (const [name, bytes] of Object.entries(all)) {
    const original = await readFile(new URL('../../../src/fonts/roboto/' + name, import.meta.url));
    assert.deepEqual(Buffer.from(bytes), original, name);
  }
  assert.equal(normal['Roboto-Regular.ttf'], all['Roboto-Regular.ttf']);
  assert.ok(!('Roboto-Italic.ttf' in await pdfFonts(false)));
});

test('PDF export embeds the italic font for empty sources alongside populated Cyrillic records', async () => {
  const file = await new PdfExportServiceFS().export([
    ...data,
    { type: 'object_data_base', source: 'empty', name: 'Пустой архив' },
  ]);
  const pdf = Buffer.from(file).toString('latin1');
  assert.match(pdf, /^%PDF-/);
  for (const face of ['Regular', 'Medium', 'Italic']) assert.ok(pdf.includes('Roboto-' + face), face);
});

test('long PDF fields wrap onto additional pages and preserve the following empty source', async () => {
  const file = await new PdfExportServiceFS().export([
    { type: 'object_data', source: 'archive', fields: [['notes', 'длинныйтекст'.repeat(1600)]] },
    { type: 'object_data_base', source: 'last', name: 'Последний архив' },
  ]);
  const pdf = Buffer.from(file).toString('latin1');
  assert.ok((pdf.match(/\/Type\s*\/Page\b/g) ?? []).length >= 3);
  assert.match(pdf, /\/ToUnicode/);
  // Only the final empty source uses italic text.
  assert.match(pdf, /Roboto-Italic/);
  assert.match(pdf, /%%EOF\s*$/);
});

test('browser CSV preserves values when field names need CSV escaping', async (t) => {
  const { downloadedFile, link } = captureDownload(t);
  new CsvExportService().export([
    {
      type: 'object_data',
      source: 'records',
      fields: [
        ['поле,ключ', 'значение,с запятой'],
        ['поле"кавычка', '"цитата"'],
        ['строка\nключ', 'первая\nвторая'],
      ],
    },
  ]);

  assert.equal(link.download, 'результат.csv');
  assert.equal(
    Buffer.from(await downloadedFile().arrayBuffer()).toString('utf8'),
    '\uFEFF"Источник: records"\n\n"поле,ключ","поле""кавычка","строка\nключ"\n' +
      '"значение,с запятой","""цитата""","первая\nвторая"\n',
  );
});

test('CSV browser and filesystem exports retain their metadata quoting', async (t) => {
  const { downloadedFile } = captureDownload(t);
  const records: ExportResult[] = [
    { type: 'object_data_base', source: 'records', name: 'Архив', info: 'Описание' },
    { type: 'object_data', source: 'records', fields: [['fio', 'Иван'], ['count', 0]] },
    { type: 'object_data', source: 'records', fields: [['enabled', false], ['fio', null]] },
  ];

  new CsvExportService().export(records);
  const table = '\nfio,count,enabled\nИван,0,\n,,false\n';
  assert.equal(new CsvExportServiceFS().export(records), '\uFEFFИсточник: Архив\nОписание\n' + table);
  assert.equal(Buffer.from(await downloadedFile().arrayBuffer()).toString('utf8'), '\uFEFF"Источник: Архив"\n"Описание"\n' + table);
});

test('CSV metadata and rows round-trip punctuation as individual cells in both exports', async (t) => {
  const { downloadedFile } = captureDownload(t);
  const name = 'Архив, "Запад"';
  const info = 'Описание\nна двух строках, "текст"';
  const field = 'Колонка, "текст"';
  const value = 'первая\rвторая';
  const records: ExportResult[] = [
    { type: 'object_data_base', source: 'test', name, info },
    { type: 'object_data', source: 'test', fields: [[field, value]] },
  ];
  await exportSearchResults(records, 'csv');
  const file = await exportSearchResults(records, 'csvFs');
  assert.ok(typeof file === 'string');
  for (const csv of [file, await downloadedFile().text()]) {
    const workbook = XLSX.read(csv.replace(/^\uFEFF/u, ''), { type: 'string', raw: true, FS: ',' });
    const rows = XLSX.utils.sheet_to_json(worksheet(workbook), { header: 1, blankrows: false });
    assert.deepEqual(rows, [[`Источник: ${name}`], [info], [field], [value]]);
  }
});

test('TXT browser and filesystem exports preserve identical Unicode text and group separators', async (t) => {
  const { downloadedFile, link } = captureDownload(t);
  const records: ExportResult[] = [
    { type: 'object_data', source: 'first', fields: [['fio', 'Иван 😃'], ['count', 0], ['empty', null]] },
    { type: 'object_data_base', source: 'first', name: 'Первый архив', info: 'Описание' },
    { type: 'object_data_base', source: 'second', name: 'Пустой архив' },
  ];
  const expected = 'Источник: Первый архив\nОписание\n\nfio = Иван 😃\ncount = 0\n\n' +
    '-----------------------\n\nИсточник: Пустой архив\n\nНет данных\n\n';

  new TxtExportService().export(records);
  assert.equal(new TxtExportServiceFS().export(records), expected);
  assert.equal(await downloadedFile().text(), expected);
  assert.equal(link.download, 'результат.txt');
});

test('Excel creates distinct valid sheet names and preserves empty source groups', () => {
  const records: ExportResult[] = [
    { type: 'object_data_base', source: 'first', name: 'A/B' },
    { type: 'object_data_base', source: 'second', name: 'A\\B' },
    { type: 'object_data_base', source: 'third', name: 'Я'.repeat(35) },
    { type: 'object_data_base', source: 'fourth', name: 'Я'.repeat(35) },
  ];
  const workbook = XLSX.read(new ExcelExportServiceFS().export(records), { type: 'array' });

  assert.deepEqual(workbook.SheetNames, ['A_B', 'A_B_1', 'Я'.repeat(31), 'Я'.repeat(29) + '_1']);
  assert.deepEqual(XLSX.utils.sheet_to_json(worksheet(workbook, 'A_B')), [{ 'Нет данных': '' }]);
});

test('browser text export releases its object URL and temporary link', (t) => {
  const { revoked, links, finishDownload } = captureDownload(t);

  new TxtExportService().export(data);

  assert.deepEqual(revoked, []);
  finishDownload();
  assert.deepEqual(revoked, ['blob:export-test']);
  assert.deepEqual(links, []);
});

test('export manager rejects inherited object keys as unsupported formats', () => {
  const manager = new ManagerExport();

  assert.throws(() => manager.export(data, '__proto__'), /Export format "__proto__" is not supported/);
  assert.throws(() => manager.export(data, 'toString'), /Export format "toString" is not supported/);
});

test('PDF document content preserves Cyrillic source metadata, records and empty groups', () => {
  const records: ExportResult[] = [
    { type: 'object_data', source: 'first', fields: [['fio', 'Иван'], ['count', 0], ['empty', null]] },
    { type: 'object_data_base', source: 'first', name: 'Первый архив', info: 'Описание' },
    { type: 'object_data_base', source: 'second', name: 'Пустой архив' },
  ];
  const original = structuredClone(records);
  const definition = buildPdfDefinition(records);

  assert.deepEqual(definition.defaultStyle, { font: 'Roboto' });
  assert.deepEqual(definition.content, [
    { text: 'Источник: Первый архив', style: 'header' },
    { text: 'Описание', style: 'subheader', margin: [0, 0, 0, 10] },
    {
      stack: [
        { text: 'fio: Иван', margin: [0, 0, 0, 2] },
        { text: 'count: 0', margin: [0, 0, 0, 2] },
      ],
      margin: [0, 0, 0, 10],
      style: 'recordBlock',
    },
    { text: '', margin: [0, 0, 0, 10] },
    { text: 'Источник: Пустой архив', style: 'header' },
    { text: '', style: 'subheader', margin: [0, 0, 0, 10] },
    { text: 'Нет данных', italics: true, margin: [0, 0, 0, 15] },
  ]);
  assert.deepEqual(records, original);
});

test('every result file omits empty fields while keeping zero, false and populated columns aligned', () => {
  const records: ExportResult[] = [
    { type: 'object_data_base', source: 'records', name: 'Архив' },
    { type: 'object_data', source: 'records', fields: [
      ['fio', 'Иван'], ['empty-null', null], ['empty-undefined', undefined], ['empty-string', ''],
      ['empty-space', ' \t\r\n\u00a0 '], ['zero', 0], ['flag', false], ['partial', ''], ['spaced', '  Текст  '],
    ] },
    { type: 'object_data', source: 'records', fields: [['fio', null], ['partial', 'Заполнено'], ['zero', '0']] },
  ];
  const original = structuredClone(records);
  const txt = buildTxtContent(records);
  const csv = buildCsvContent(records);
  const pdf = JSON.stringify(buildPdfDefinition(records));
  const workbook = XLSX.read(new ExcelExportServiceFS().export(records), { type: 'array' });
  const sheet = workbook.Sheets['Архив'];
  assert.ok(sheet);
  const table = XLSX.utils.sheet_to_json(sheet, { header: 1 });
  const excel = JSON.stringify(table);
  for (const output of [txt, csv, pdf, excel]) {
    assert.doesNotMatch(output, /empty-(?:null|undefined|string|space)/);
    assert.match(output, /Заполнено/);
    assert.match(output, /  Текст  /);
  }
  assert.match(txt, /zero = 0\nflag = false\n/);
  assert.equal(csv, '\uFEFFИсточник: Архив\n\nfio,zero,flag,spaced,partial\nИван,0,false,  Текст  ,\n,0,,,Заполнено\n');
  assert.deepEqual(table[0], ['fio', 'zero', 'flag', 'spaced', 'partial']);
  assert.deepEqual(XLSX.utils.sheet_to_json(sheet), [
    { fio: 'Иван', zero: 0, flag: false, spaced: '  Текст  ' },
    { zero: '0', partial: 'Заполнено' },
  ]);
  assert.match(pdf, /zero: 0/);
  assert.match(pdf, /flag: false/);
  assert.deepEqual(records, original);
});

test('records with only empty fields use the existing no-data source message in files', () => {
  const records: ExportResult[] = [{ type: 'object_data', source: 'blank', fields: [['empty-field', ' \n '], ['null-field', null]] }];
  const original = structuredClone(records);
  const outputs = [buildTxtContent(records), buildCsvContent(records), JSON.stringify(buildPdfDefinition(records))];
  const workbook = XLSX.read(new ExcelExportServiceFS().export(records), { type: 'array' });
  outputs.push(JSON.stringify(XLSX.utils.sheet_to_json(worksheet(workbook, 'blank'))));
  for (const output of outputs) {
    assert.doesNotMatch(output, /empty-field|null-field/);
    assert.match(output, /Нет данных/);
  }
  assert.deepEqual(records, original);
});

test('export format registry drives every browser and filesystem exporter', async () => {
  const manager = new ManagerExport();
  assert.deepEqual(manager.supportedFormats.sort(), [
    'csv', 'csvFs', 'excel', 'excelFs', 'pdf', 'pdfFs', 'txt', 'txtFs',
  ]);

  const txt = manager.export(data, getExportFormat('txt').fsFormat);
  const csv = manager.export(data, getExportFormat('csv').fsFormat);
  const excel = manager.export(data, getExportFormat('excel').fsFormat);
  const pdf = await manager.export(data, getExportFormat('pdf').fsFormat);
  assert.equal(typeof txt, 'string');
  assert.equal(typeof csv, 'string');
  assert.ok(excel instanceof Uint8Array);
  assert.ok(pdf instanceof Uint8Array);
  assert.equal(getExportFormat('excel').extension, 'xlsx');
  assert.equal(EXPORT_FORMATS.length, 4);
  assert.throws(() => getExportFormat('unknown'), /Export format "unknown" is not supported/);
});

test('sparse CSV and Excel rows keep ordinary values for keys inherited from Object', () => {
  const records: ExportResult[] = [
    { type: 'object_data', source: 'source', fields: [['constructor', 'one'], ['__proto__', 'two']] },
    { type: 'object_data', source: 'source', fields: [['toString', 'three']] },
  ];
  assert.equal(buildCsvContent(records), '\uFEFFИсточник: source\n\nconstructor,__proto__,toString\none,two,\n,,three\n');
  const book = XLSX.read(new ExcelExportServiceFS().export(records), { type: 'array' });
  assert.deepEqual(XLSX.utils.sheet_to_json(worksheet(book), { header: 1, defval: '' }), [
    ['constructor', '__proto__', 'toString'], ['one', 'two', ''], ['', '', 'three'],
  ]);
});
