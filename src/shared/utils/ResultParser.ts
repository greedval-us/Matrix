import type { SearchItem } from '../ipc/search';

export type { SearchItem };
export type ParsedResult = ReturnType<ResultParser['parse']>;

export function visibleResultFields(fields: Record<string, string> = {}) {
  const visible: [string, string][] = [];
  for (const key of Object.keys(fields)) {
    if (key.toLowerCase() === 'id') continue;
    const value = fields[key];
    if (typeof value === 'string') visible.push([key, value]);
  }
  return visible;
}

export function createRecordFingerprint(fields: [string, string][] = []) {
  return JSON.stringify(
    [...fields]
      .map(([key, value]) => [String(key), String(value ?? '')] as const)
      .sort(([left], [right]) => left.localeCompare(right)),
  );
}

export class ResultParser {
  parse(item: SearchItem) {
    if (item.object_data_base)
      return this.parseObjectDataBase(item.object_data_base, item.field_labels);
    if (item.object_data) return this.parseObjectData(item.object_data);
    if (item.object_grouped) return this.parseObjectGrouped(item.object_grouped);
    if (item.object_add_search) return this.parseObjectAddSearch(item.object_add_search);
    return { type: 'unknown', label: 'Неизвестно' } as const;
  }

  parseObjectDataBase(
    obj: NonNullable<SearchItem['object_data_base']>,
    fieldLabels: SearchItem['field_labels'],
  ) {
    return {
      type: 'object_data_base' as const,
      source: obj.name_table,
      name: obj.name,
      type_sources: obj.type,
      info: obj.info,
      country: obj.country,
      count: obj.count,
      relevance_date: obj.relevance_date,
      trust: obj.trust,
      ...(fieldLabels && Object.keys(fieldLabels).length ? { fieldLabels } : {}),
    };
  }

  parseObjectData(obj: NonNullable<SearchItem['object_data']>) {
    return {
      type: 'object_data' as const,
      source: obj.source_name,
      fields: visibleResultFields(obj.fields),
    };
  }

  parseObjectGrouped(obj: NonNullable<SearchItem['object_grouped']>) {
    return {
      type: 'object_grouped' as const,
      label: 'Группировка',
      key: obj.key,
      items: obj.item,
    };
  }

  parseObjectAddSearch(obj: NonNullable<SearchItem['object_add_search']>) {
    return {
      type: 'object_add_search' as const,
      label: 'Рекомендованный поиск',
      fields: obj.item,
    };
  }
}
