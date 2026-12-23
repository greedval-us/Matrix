import { reportList, type ReportData } from '../services/report/reportData.ts';
import { SEARCH_FIELDS } from '../../shared/constants/searchItems.ts';
import { REPORT_IDENTIFIER_ALIASES } from '../../shared/constants/reportPolicy.ts';
import { key as translatedKeys } from '../../shared/constants/translateKey.ts';
import {
  normalizeReportIdentifier,
  reportIdentifierKey,
} from '../../shared/utils/reportIdentifiers.ts';

const fieldAliases = new Map<string, string>();
const labels: Readonly<Record<string, string>> = translatedKeys;
const aliasKey = (value: string) => String(value).trim().toLowerCase();
const wholeTextFields = new Set(['fio', 'date_of_birth']);

for (const { type, label } of SEARCH_FIELDS) {
  fieldAliases.set(type, type);
  fieldAliases.set(aliasKey(label), type);
}
for (const [field, aliases] of Object.entries(REPORT_IDENTIFIER_ALIASES)) {
  for (const alias of aliases) fieldAliases.set(aliasKey(alias), field);
}
// This role is already displayed by the report, but does not extend collection.
fieldAliases.set('work_phone', 'number');
for (const [alias, field] of [...fieldAliases]) {
  if (labels[alias]) fieldAliases.set(aliasKey(labels[alias]), field);
}

function searchValues(field: string, rawValue: unknown) {
  if (typeof rawValue !== 'string' && typeof rawValue !== 'number') return [];
  const text = String(rawValue).trim();
  if (!text) return [];
  // Valid identifiers can themselves contain punctuation used by lists, e.g. email local parts.
  const exact = normalizeReportIdentifier(field, text);
  if (exact) return [exact.value];
  const parts = text.split(wholeTextFields.has(field) ? /[;|\r\n]+/ : /[;,|\r\n]+/);
  return parts.flatMap((part) => {
    const value = part.trim();
    if (!value) return [];
    if (wholeTextFields.has(field)) return [value];
    const identifier = normalizeReportIdentifier(field, value);
    if (identifier) return [identifier.value];
    // Try the whole formatted identifier first so a phone is never fragmented.
    const tokens = value.split(/\s+/);
    const identifiers = tokens.map((token) => normalizeReportIdentifier(field, token));
    if (tokens.length > 1 && identifiers.every((item) => item !== null))
      return identifiers.map((item) => item.value);
    return [value];
  });
}

export function getReportSearchValues(key: unknown, rawValue: unknown) {
  if (typeof key !== 'string') return [];
  const field = fieldAliases.get(aliasKey(key));
  return field ? searchValues(field, rawValue).map((value) => ({ field, value })) : [];
}

/** Found searchable values only; requesting a seed alone is not evidence. */
export function buildReportSearchSummary(
  report: ReportData | null = {},
): { field: string; values: string[] }[] {
  const groups = new Map<string, Set<string>>();
  const seedKeys = new Set<string>();

  for (const [key, rawValue] of Object.entries(report?.seedQuery || {})) {
    for (const { field, value } of getReportSearchValues(key, rawValue))
      seedKeys.add(reportIdentifierKey(field, value));
  }

  function append(key: unknown, rawValue: unknown, skipSeed = false) {
    for (const { field, value } of getReportSearchValues(key, rawValue)) {
      if (skipSeed && seedKeys.has(reportIdentifierKey(field, value))) continue;
      const values = groups.get(field);
      if (values) values.add(value);
      else groups.set(field, new Set([value]));
    }
  }

  for (const record of reportList(report?.records)) {
    for (const pair of reportList(record?.fields)) {
      if (Array.isArray(pair)) append(pair[0], pair[1]);
    }
  }
  for (const identifier of reportList(report?.identifiers)) {
    const sourced = reportList(identifier?.sources).some(
      (source) => source != null && String(source).trim() !== '',
    );
    append(identifier?.field, identifier?.value, !sourced);
  }
  for (const aggregate of reportList(report?.aggregates)) {
    for (const item of reportList(aggregate?.items)) append(aggregate?.key, item?.value);
  }

  return [...groups].map(([field, values]) => ({ field, values: [...values] }));
}
