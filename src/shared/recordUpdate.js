// @ts-check
import { normalizeControlValues } from './constants/controlRecord.js';

/** @typedef {import('../../.cache/proto/matrix/records/v1/UpdateRequest.ts').UpdateRequest__Output} WireUpdate */
/** @typedef {{ rowId: string, values: WireUpdate['values'], expectedValues?: WireUpdate['expected_values'] }} RecordUpdate */

/** @param {RecordUpdate} request */
export function normalizeRecordUpdate({ rowId, values, expectedValues }) {
  const changes = normalizeControlValues(values);
  if (expectedValues === undefined) return { rowId, values: changes };
  const original = normalizeControlValues(expectedValues);
  const keys = Object.keys(changes);
  if (keys.length !== Object.keys(original).length || keys.some(key => !Object.hasOwn(original, key))) {
    throw new Error('Исходные значения не соответствуют изменённым полям.');
  }
  return { rowId, values: changes, expectedValues: original };
}

/**
 * @param {RecordUpdate} request
 * @returns {WireUpdate}
 */
export function toUpdateRequest({ rowId, values, expectedValues = {} }) {
  return { id: rowId, values, expected_values: expectedValues };
}
