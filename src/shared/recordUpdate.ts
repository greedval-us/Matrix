import type { UpdateRequest__Output as WireUpdate } from '../../.cache/proto/matrix/records/v1/UpdateRequest.ts';
import { normalizeControlValues } from './constants/controlRecord.ts';

export type { WireUpdate };

export type RecordUpdate = {
  rowId: string;
  values: WireUpdate['values'];
  expectedValues?: WireUpdate['expected_values'];
};

export type RecordInput = Omit<RecordUpdate, 'expectedValues'> & { expectedValues?: unknown };

export function normalizeRecordUpdate({ rowId, values, expectedValues }: RecordInput) {
  const changes = normalizeControlValues(values);
  if (expectedValues === undefined) return { rowId, values: changes };
  const original = normalizeControlValues(expectedValues);
  const keys = Object.keys(changes);
  if (
    keys.length !== Object.keys(original).length ||
    keys.some((key) => !Object.hasOwn(original, key))
  ) {
    throw new Error('Исходные значения не соответствуют изменённым полям.');
  }
  return { rowId, values: changes, expectedValues: original };
}

export function toUpdateRequest({ rowId, values, expectedValues = {} }: RecordUpdate): WireUpdate {
  return { id: rowId, values, expected_values: expectedValues };
}
