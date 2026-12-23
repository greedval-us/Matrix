import type { Row } from '../services/records/recordsTypes';
const BYTE_UNIT = 1024;
const FILE_SIZE_UNITS = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
const numberFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

export function attachmentCount(row: { fileCount?: number; files: readonly unknown[] }) {
  return row.fileCount ?? row.files.length;
}

export function getRecordValue(row: Row, key: string) {
  return Object.hasOwn(row.values, key) ? row.values[key] : null;
}

export function formatRecordValue(value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return 'Не удалось отобразить значение';
    }
  }
  return String(value);
}

export function displayRecordValue(row: Row, key: string) {
  const value = formatRecordValue(getRecordValue(row, key));
  return key === 'date' ? value.replace(/^(\d{4})-(\d{2})-(\d{2})$/u, '$3.$2.$1') : value;
}

export function formatAttachmentSize(size: number | null) {
  if (size === null || !Number.isFinite(size) || size < 0) return 'Размер неизвестен';
  const unit =
    size === 0
      ? 0
      : Math.min(Math.floor(Math.log(size) / Math.log(BYTE_UNIT)), FILE_SIZE_UNITS.length - 1);
  return `${numberFormatter.format(size / BYTE_UNIT ** Math.max(0, unit))} ${FILE_SIZE_UNITS[Math.max(0, unit)]}`;
}

export const attachmentOperationKey = (rowId: string, fileId: string) =>
  JSON.stringify([rowId, fileId]);
