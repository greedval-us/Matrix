// @ts-check
/** @typedef {import('../ipc/search').SearchItem} SearchItem */
/** @typedef {ReturnType<ResultParser['parse']>} ParsedResult */

/** @param {Record<string, string>} fields */
export function visibleResultFields(fields = {}) {
  /** @type {[string, string][]} */
  const visible = []
  for (const key of Object.keys(fields)) {
    if (key.toLowerCase() !== 'id') visible.push([key, /** @type {string} */ (fields[key])])
  }
  return visible
}

/** @param {[string, string][]} fields */
export function createRecordFingerprint(fields = []) {
  return JSON.stringify(
    [...fields]
      .map(([key, value]) => /** @type {const} */ ([String(key), String(value ?? '')]))
      .sort(([left], [right]) => left.localeCompare(right))
  )
}

export class ResultParser {
  /** @param {SearchItem} item */
  parse(item) {
    if (item.object_data_base) return this.parseObjectDataBase(item.object_data_base, item.field_labels)
    if (item.object_data) return this.parseObjectData(item.object_data)
    if (item.object_grouped) return this.parseObjectGrouped(item.object_grouped)
    if (item.object_add_search) return this.parseObjectAddSearch(item.object_add_search)
    return /** @type {const} */ ({ type: 'unknown', label: 'Неизвестно' })
  }

  /** @param {NonNullable<SearchItem['object_data_base']>} obj @param {SearchItem['field_labels']} fieldLabels */
  parseObjectDataBase(obj, fieldLabels) {
    return {
      type: /** @type {const} */ ('object_data_base'),
      source: obj.name_table,
      name: obj.name,
      type_sources: obj.type,
      info: obj.info,
      country: obj.country,
      count: obj.count,
      relevance_date: obj.relevance_date,
      trust: obj.trust,
      ...(fieldLabels && Object.keys(fieldLabels).length ? { fieldLabels } : {})
    }
  }

  /** @param {NonNullable<SearchItem['object_data']>} obj */
  parseObjectData(obj) {
    return {
      type: /** @type {const} */ ('object_data'),
      source: obj.source_name,
      fields: visibleResultFields(obj.fields)
    }
  }

  /** @param {NonNullable<SearchItem['object_grouped']>} obj */
  parseObjectGrouped(obj) {
    return {
      type: /** @type {const} */ ('object_grouped'),
      label: 'Группировка',
      key: obj.key,
      items: obj.item
    }
  }

  /** @param {NonNullable<SearchItem['object_add_search']>} obj */
  parseObjectAddSearch(obj) {
    return {
      type: /** @type {const} */ ('object_add_search'),
      label: 'Рекомендованный поиск',
      fields: obj.item
    }
  }
}
