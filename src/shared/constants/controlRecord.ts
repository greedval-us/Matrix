export const DEFAULT_CONTROL_LOCATION = 'Неизвестно';
export const CONTROL_LOCATIONS = Object.freeze(['В РФ', 'Выехал из РФ', DEFAULT_CONTROL_LOCATION]);
export const CONTROL_FILTER_MAX_LENGTH = 4096;

export const CONTROL_RECORD_FIELDS = Object.freeze(
  [
    { key: 'date', label: 'Дата', type: 'date' },
    { key: 'source_id', label: 'Telegram ID', type: 'text', maxLength: 255 },
    { key: 'number', label: 'Номер', type: 'text', maxLength: 64 },
    { key: 'fio', label: 'ФИО', type: 'text', maxLength: 255 },
    { key: 'date_of_birth', label: 'Дата рождения', type: 'textarea', maxBytes: 65535 },
    { key: 'group_chat_locality', label: 'Группа, чат, н.п.', type: 'text', maxLength: 255 },
    { key: 'initiator', label: 'Инициатор', type: 'text', maxLength: 255 },
    { key: 'executor', label: 'Исполнитель', type: 'text', maxLength: 255 },
    { key: 'location', label: 'Находится', type: 'select', options: CONTROL_LOCATIONS },
    { key: 'note', label: 'Примечание', type: 'textarea', maxBytes: 65535 },
    { key: 'realization', label: 'Реализация', type: 'textarea', maxBytes: 65535 },
    { key: 'intersections', label: 'Пересечения', type: 'textarea', maxBytes: 65535 },
  ].map((field) => Object.freeze(field)),
);

export const CONTROL_FILTER_FIELDS = Object.freeze([
  'id',
  ...CONTROL_RECORD_FIELDS.map(({ key }) => key),
]);

function validDate(value: string) {
  if (value === '') return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year = 0, month = 0, day = 0] = value.split('-').map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1000 && month >= 1 && month <= 12 && day >= 1 && day <= (days[month - 1] ?? 0);
}

export function normalizeControlValues(values: unknown, { create = false } = {}) {
  if (!values || typeof values !== 'object' || Array.isArray(values))
    throw new Error('Некорректные поля записи.');
  const entries: [string, unknown][] = Object.entries(values);
  const result: [string, string][] = [];
  if (!create && !entries.length) throw new Error('Укажите хотя бы одно поле записи.');
  const encoder = new TextEncoder();
  for (const [key, value] of entries) {
    const field = CONTROL_RECORD_FIELDS.find((candidate) => candidate.key === key);
    if (!field) throw new Error(`Недопустимое поле записи: ${key}.`);
    if (typeof value !== 'string') throw new Error(`Поле «${field.label}» должно содержать текст.`);
    if (field.type === 'date' && !validDate(value))
      throw new Error(`Укажите корректную дату в поле «${field.label}».`);
    if (field.options && !field.options.includes(value))
      throw new Error(`Выберите значение поля «${field.label}» из списка.`);
    if (field.maxLength && [...value].length > field.maxLength)
      throw new Error(`Поле «${field.label}»: не более ${field.maxLength} символов.`);
    if (field.maxBytes && encoder.encode(value).length > field.maxBytes)
      throw new Error(`Поле «${field.label}» превышает допустимый объём текста (65 535 байт).`);
    result.push([key, value]);
  }
  return Object.fromEntries(result);
}

export function normalizeControlFilters(filters: unknown = {}) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters))
    throw new Error('Некорректные фильтры по столбцам.');
  const entries: [string, string][] = [];
  for (const [key, raw] of Object.entries(filters)) {
    if (
      !CONTROL_FILTER_FIELDS.includes(key) ||
      typeof raw !== 'string' ||
      !raw.isWellFormed() ||
      [...raw].length > CONTROL_FILTER_MAX_LENGTH
    )
      throw new Error('Некорректные фильтры по столбцам.');
    const value = raw.trim();
    if (!value) continue;
    if (key === 'date' && !validDate(value)) throw new Error('Укажите корректную дату в фильтре.');
    if (key === 'location' && !CONTROL_LOCATIONS.includes(value))
      throw new Error('Выберите значение фильтра «Находится» из списка.');
    entries.push([key, value]);
  }
  return Object.fromEntries(entries);
}
