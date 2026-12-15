// @ts-check
const BYTE_UNIT = 1024;
const FILE_SIZE_UNITS = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
const numberFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

/** @param {{ fileCount?: number, files: readonly unknown[] }} row */
export function attachmentCount(row) {
  return row.fileCount ?? row.files.length;
}

/** @param {import('../services/records/recordsTypes').Row} row @param {string} key */
export function getRecordValue(row, key) {
  return Object.hasOwn(row.values, key) ? row.values[key] : null;
}

/** @param {unknown} value */
export function formatRecordValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
  if (typeof value === 'object') {
    try { return JSON.stringify(value); }
    catch { return 'Не удалось отобразить значение'; }
  }
  return String(value);
}

/** @param {number | null} size */
export function formatAttachmentSize(size) {
  if (size === null || !Number.isFinite(size) || size < 0) return 'Размер неизвестен';
  const unit = size === 0 ? 0 : Math.min(Math.floor(Math.log(size) / Math.log(BYTE_UNIT)), FILE_SIZE_UNITS.length - 1);
  return `${numberFormatter.format(size / BYTE_UNIT ** Math.max(0, unit))} ${FILE_SIZE_UNITS[Math.max(0, unit)]}`;
}

/** @param {string} rowId @param {string} fileId */
export const attachmentOperationKey = (rowId, fileId) => JSON.stringify([rowId, fileId]);
