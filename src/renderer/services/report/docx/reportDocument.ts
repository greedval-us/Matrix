import { APP_DISPLAY_NAME } from '../../../../shared/constants/appDisplayName.js';
import { getSearchField } from '../../../../shared/constants/searchItems.js';
import { key as fieldLabels } from '../../../../shared/constants/translateKey.js';
import { groupReportRecords } from '../../../utils/reportRecordGroups.js';
import { buildReportSearchSummary } from '../../../utils/reportSearchSummary.js';
import { nonEmptyResultFields } from '../../../../shared/utils/resultFields.js';
import type { Report, FieldPair } from '../reportTypes';
import { FieldsCell, heading, PAGE, paragraph, table } from './wordMarkup.ts';

const labels: Readonly<Record<string, string>> = fieldLabels;
const PHONE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  number_work: 'Рабочий телефон', phone_work: 'Рабочий телефон', work_number: 'Рабочий телефон', work_phone: 'Рабочий телефон',
  number_house: 'Домашний телефон', phone_house: 'Домашний телефон', home_phone: 'Домашний телефон', home_number: 'Домашний телефон',
  phone_mob: 'Мобильный телефон', mobile_phone: 'Мобильный телефон', phone_dop: 'Дополнительный телефон',
  phone_client: 'Телефон клиента', phone_contragent: 'Телефон контрагента',
});

function valueText(value: unknown) {
  if (value === undefined) return 'Не задано';
  if (value === null) return 'null';
  if (value === '') return 'Пустая строка';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value, null, 2) ?? String(value);
}

function fieldText(key: string) {
  const original = String(key);
  const label = (Object.hasOwn(PHONE_LABELS, original) ? PHONE_LABELS[original] : '')
    || getSearchField(original)?.label || (Object.hasOwn(labels, original) ? labels[original] : '');
  return label || original;
}

function fieldOrder(key: string) {
  const label = fieldText(key).toLowerCase();
  if (label === 'фио') return 0;
  if (label === 'дата рождения') return 1;
  if (label.includes('телефон')) return 2;
  if (label === 'email') return 3;
  return 4;
}

function recordCell(fields: FieldPair[]) {
  const sorted = [...fields].sort(([left], [right]) => fieldOrder(left) - fieldOrder(right));
  return new FieldsCell(sorted.map(([key, value]) => [fieldText(key), valueText(value)]));
}

function aggregateCell(key: string, item: Report['aggregates'][number]['items'][number]) {
  const fields: FieldPair[] = nonEmptyResultFields([
    ['Поле', fieldText(key)], ['Значение', item.value], ['Количество', item.count],
  ]);
  return new FieldsCell(fields.map(([label, value]) => [fieldText(label), valueText(value)]), 'Сводные данные сервера');
}

function queryText(query: Report['seedQuery'] | string) {
  if (typeof query === 'string') return query;
  return Object.entries(query || {}).map(([field, value]) => `${getSearchField(field)?.label || field}: ${valueText(value)}`).join('\n') || 'Не указан';
}

function collectionCauses(report: Report) {
  const causes = new Set<string>();
  for (const value of [...(report.warnings || []), ...(report.queries || []).map((query) => query.error)]) {
    if (!value) continue;
    const cause = String(value).trim()
      .replace(/^Запрос \S+(?: завершился с ошибкой:|:)\s*/u, '')
      .replace('; API не поддерживает получение следующей страницы.', '.');
    if (report.cancelled && cause === 'Сбор отчёта остановлен пользователем. Уже полученные данные сохранены.') continue;
    if (cause) causes.add(cause);
  }
  return [...causes];
}

function formattedDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Дата не указана';
  return new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Moscow',
  }).format(date) + ' МСК';
}

function sourceReferences(keys: string[], sourceNames: Map<string, string>) {
  const ids = [...new Set((Array.isArray(keys) ? keys : [])
    .filter((key) => key != null && String(key).trim() !== '').map(String))];
  return ids.length ? ids.map((key) => sourceNames.get(key) || key) : ['База не указана'];
}

function sourceLabels(report: Report) {
  const labels = new Map<string, string>();
  for (const source of report.sources || []) {
    const id = String(source.id);
    labels.set(id, String(source.name ?? '').trim() ? String(source.name) : id);
  }
  const counts = new Map<string, number>();
  for (const name of labels.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  for (const [id, name] of labels) {
    if (counts.get(name) !== 1) labels.set(id, `${name} (${id})`);
  }
  return labels;
}

function dataRows(report: Report) {
  const sourceNames = sourceLabels(report);
  const rows: [string, FieldsCell][] = [];
  for (const group of groupReportRecords(report.records || [])) {
    const cell = recordCell(group.fields);
    for (const source of sourceReferences(group.sources, sourceNames)) rows.push([source, cell]);
  }
  for (const aggregate of report.aggregates || []) {
    for (const item of Array.isArray(aggregate.items) ? aggregate.items : []) {
      if (!item || !nonEmptyResultFields([['value', item.value], ['count', item.count]]).length) continue;
      const cell = aggregateCell(aggregate.key, item);
      for (const source of sourceReferences(aggregate.sources, sourceNames)) {
        rows.push([source, cell]);
      }
    }
  }
  return rows;
}

export function documentBody(report: Report) {
  const body = [
    paragraph('Отчёт по результатам поиска', { style: 'Title', keepNext: true }),
    paragraph(`Исходный запрос: ${queryText(report.seedQuery)}`),
    paragraph(`Сформирован ${formattedDate(report.createdAt)}`, { style: 'Subtitle' }),
  ];
  const causes = collectionCauses(report);
  if (report.cancelled) body.push(paragraph('Сбор остановлен пользователем.', { bold: true }));
  else if (!report.complete || causes.length) body.push(paragraph('Сбор завершён частично.', { bold: true }));
  causes.forEach((cause) => body.push(paragraph(cause, { style: 'Note' })));

  const summary = buildReportSearchSummary(report);
  const rows = dataRows(report);
  if (summary.length || rows.length) {
    body.push(heading('Найденные поисковые значения'));
    body.push(summary.length
      ? table(['Поле', 'Все найденные значения'], summary.map(({ field, values }) => [
        getSearchField(field)?.label || field, values.join('; '),
      ]), [2200, 7438])
      : paragraph('Поисковые значения не найдены.'));
    body.push(heading('Данные по базам'));
    if (rows.length) {
      body.push(table(['База данных', 'Связанные данные'], rows, [2300, 7338]));
    } else body.push(paragraph('Связанные данные по базам не получены.'));
  } else body.push(paragraph('Данные не найдены.'));
  body.push(`<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader"/><w:footerReference w:type="default" r:id="rIdFooter"/><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/><w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin}" w:left="${PAGE.margin}" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr>`);
  return body.join('');
}

export function getReportFileName(report: Report) {
  const date = new Date(report?.createdAt);
  const datePart = Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
    : 'без-даты';
  const queryPart = Array.from(queryText(report?.seedQuery).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/\s+/g, ' ').replace(/[. ]+$/g, '').trim()).slice(0, 80).join('').replace(/[. ]+$/g, '') || 'поиск';
  return `Отчёт ${APP_DISPLAY_NAME} ${datePart} ${queryPart}.docx`;
}
