import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecordFingerprint, ResultParser } from '../../../src/shared/utils/ResultParser.ts';

test('result parser removes the service id field', () => {
  const parser = new ResultParser();
  const result = parser.parse({
    field_labels: {},
    object_data: {
      source_name: 'vtb_2022',
      fields: { id: '42', number: '79000000000', fio: 'Иванов Иван' },
    },
  });

  assert.equal(result.type, 'object_data');
  assert.deepEqual(result.fields, [
    ['number', '79000000000'],
    ['fio', 'Иванов Иван'],
  ]);
});

test('parsing visible fields skips technical IDs without reading their values', () => {
  const fields: Record<string, string> = Object.create({ inherited: 'ignored' });
  fields.mail = 'person@example.test';
  let idReads = 0;
  Object.defineProperty(fields, 'ID', {
    enumerable: true,
    get() {
      idReads++;
      return 'technical-id';
    },
  });
  fields.number = '79000000000';

  const record = new ResultParser().parse({
    field_labels: {},
    object_data: { source_name: 'archive', fields },
  });

  assert.equal(idReads, 0);
  assert.equal(record.type, 'object_data');
  assert.deepEqual(record.fields, [
    ['mail', 'person@example.test'],
    ['number', '79000000000'],
  ]);
});

test('record fingerprints ignore field order but preserve every value difference', () => {
  const first = createRecordFingerprint([
    ['number', '79000000000'],
    ['fio', 'Иванов Иван'],
  ]);
  const reordered = createRecordFingerprint([
    ['fio', 'Иванов Иван'],
    ['number', '79000000000'],
  ]);
  const changed = createRecordFingerprint([
    ['number', '79000000000'],
    ['fio', 'Иванов  Иван'],
  ]);

  assert.equal(first, reordered);
  assert.notEqual(first, changed);
});
