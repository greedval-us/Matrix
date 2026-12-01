export function visibleResultFields(fields = {}) {
  const visible = []
  for (const key of Object.keys(fields)) {
    if (key.toLowerCase() !== 'id') visible.push([key, fields[key]])
  }
  return visible
}

export function createRecordFingerprint(fields = []) {
  return JSON.stringify(
    [...fields]
      .map(([key, value]) => [String(key), String(value ?? '')])
      .sort(([left], [right]) => left.localeCompare(right))
  )
}

export class ResultParser {
  constructor() {
    this.handlers = {
      object_data_base: this.parseObjectDataBase,
      object_data: this.parseObjectData,
      object_grouped: this.parseObjectGrouped,
      object_add_search: this.parseObjectAddSearch
    }
  }

  parse(item) {

    for (const key of Object.keys(this.handlers)) {
      if (item[key]) {
        return this.handlers[key].call(this, item[key], item.field_labels)
      }
    }

    return { type: 'unknown', label: 'Неизвестно' }
  }

  // =====================
  // Handlers
  // =====================
  parseObjectDataBase(obj, fieldLabels) {
    return {
      type: 'object_data_base',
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

  parseObjectData(obj) {
    return {
      type: 'object_data',
      source: obj.source_name,
      fields: visibleResultFields(obj.fields)
    }
  }

  parseObjectGrouped(obj) {
    return {
      type: 'object_grouped',
      label: 'Группировка',
      key: obj.key,
      items: obj.item
    }
  }

  parseObjectAddSearch(obj) {
    return {
      type: 'object_add_search',
      label: 'Рекомендованный поиск',
      fields: obj.item
    }
  }
}
