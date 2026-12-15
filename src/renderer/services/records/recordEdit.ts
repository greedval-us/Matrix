import { normalizeControlValues } from '../../../shared/constants/controlRecord.js';
import type { RecordUpdate } from '../../../shared/recordUpdate.js';

export type Values = RecordUpdate['values'];
type SaveCommand =
  | { mode: 'create'; request: { values: Values } }
  | { mode: 'edit'; request: Required<RecordUpdate> };

export type Editor = { mode: 'create'; rowId: null; values: Values } | RecordEdit;

export interface RecordEdit {
  mode: 'edit';
  rowId: string;
  original: Readonly<Values>;
  values: Values;
}

export function startEdit(rowId: string, values: Values): RecordEdit {
  return { mode: 'edit', rowId, original: Object.freeze({ ...values }), values };
}

export function prepareSave(editor: Editor): SaveCommand | null {
  if (editor.mode === 'create') {
    return { mode: 'create', request: { values: normalizeControlValues(editor.values, { create: true }) } };
  }
  const values: Values = {};
  const expectedValues: Values = {};
  for (const [key, original] of Object.entries(editor.original)) {
    const value = editor.values[key];
    if (value === undefined || value === original) continue;
    values[key] = value;
    expectedValues[key] = original;
  }
  if (!Object.keys(values).length) return null;
  return { mode: 'edit', request: { rowId: editor.rowId, values: normalizeControlValues(values), expectedValues } };
}
