import { getSearchField } from '../../../../shared/constants/searchItems.ts';
import { groupReportRecords } from '../../../utils/reportRecordGroups.ts';
import { nonEmptyResultFields } from '../../../../shared/utils/resultFields.ts';
import { reportList, type ReportDocument, type AggregateItem } from '../reportData.ts';
import type { FieldPair } from '../reportTypes';
import { reportFieldLabel, reportSourceLabels } from '../../../utils/reportLabels.ts';
import { FieldsCell } from './wordMarkup.ts';

const PHONE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  number_work: 'Рабочий телефон',
  phone_work: 'Рабочий телефон',
  work_number: 'Рабочий телефон',
  work_phone: 'Рабочий телефон',
  number_house: 'Домашний телефон',
  phone_house: 'Домашний телефон',
  home_phone: 'Домашний телефон',
  home_number: 'Домашний телефон',
  phone_mob: 'Мобильный телефон',
  mobile_phone: 'Мобильный телефон',
  phone_dop: 'Дополнительный телефон',
  phone_client: 'Телефон клиента',
  phone_contragent: 'Телефон контрагента',
});

export function valueText(value: unknown) {
  if (value === undefined) return 'Не задано';
  if (value === null) return 'null';
  if (value === '') return 'Пустая строка';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value, null, 2) ?? String(value);
}

function fieldText(key: string) {
  const original = String(key);
  const label =
    (Object.hasOwn(PHONE_LABELS, original) ? PHONE_LABELS[original] : '') ||
    getSearchField(original)?.label ||
    reportFieldLabel(original);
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

function aggregateCell(key: string, item: AggregateItem) {
  const fields: FieldPair[] = nonEmptyResultFields([
    ['Поле', fieldText(key)],
    ['Значение', item.value],
    ['Количество', item.count],
  ]);
  return new FieldsCell(
    fields.map(([label, value]) => [fieldText(label), valueText(value)]),
    'Сводные данные сервера',
  );
}

function sourceReferences(keys: readonly string[] | undefined, sourceNames: Map<string, string>) {
  const ids = [
    ...new Set(
      reportList(keys)
        .filter((key) => key != null && String(key).trim() !== '')
        .map(String),
    ),
  ];
  return ids.length ? ids.map((key) => sourceNames.get(key) || key) : ['База не указана'];
}

export function dataRows(report: ReportDocument) {
  const sourceNames = reportSourceLabels(report.sources);
  const rows: [string, FieldsCell][] = [];
  for (const group of groupReportRecords(report.records || [])) {
    const cell = recordCell(group.fields);
    for (const source of sourceReferences(group.sources, sourceNames)) rows.push([source, cell]);
  }
  for (const aggregate of report.aggregates || []) {
    for (const item of reportList(aggregate.items)) {
      if (
        !item ||
        !nonEmptyResultFields([
          ['value', item.value],
          ['count', item.count],
        ]).length
      )
        continue;
      const cell = aggregateCell(aggregate.key, item);
      for (const source of sourceReferences(aggregate.sources, sourceNames)) {
        rows.push([source, cell]);
      }
    }
  }
  return rows;
}
