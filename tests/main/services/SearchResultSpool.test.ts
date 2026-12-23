import { decodeResult } from '../../../src/main/services/search/spoolProtocol.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { SearchResultSpool } from '../../../src/main/services/SearchResultSpool.ts';

test('disk-backed search retains every document and reads bounded slices by source', async () => {
  const spool = await SearchResultSpool.create();
  try {
    const source = (key: string, name: string) => ({ field_labels: {}, object_data_base: { name_table: key, name, info: '', type: '', country: '', count: '', relevance_date: '', trust: '' } });
    const row = (key: string, fields: Record<string, string>) => ({ field_labels: {}, object_data: { source_name: key, fields } });
    await spool.append([
      { ...source('a', 'First'), field_labels: { number: 'Номер' } },
      row('a', { id: '1', number: '7978000', city: 'One' }),
      row('a', { city: 'One', number: '7978000', id: '2' }),
      row('a', { id: '3', number: '7978001', city: 'Two' }),
      source('b', 'Second'),
      row('b', { id: '4', number: '7978000', city: 'One' }),
    ]);
    const summary = await spool.summary();
    assert.equal(summary.recordCount, 4);
    assert.deepEqual(summary.sources.map(({ source, name, recordCount }) => [source, name, recordCount]), [
      ['a', 'First', 3], ['b', 'Second', 1],
    ]);
    assert.deepEqual(summary.fieldLabels, { number: 'Номер' });
    assert.deepEqual(await spool.read('a', 1, 1), [[['city', 'One'], ['number', '7978000']]]);
    assert.deepEqual(await spool.read('a', 2, 1), [[['number', '7978001'], ['city', 'Two']]]);
    assert.deepEqual(await spool.read('a', 3, 1), []);
    await assert.rejects(spool.read('a', 0, 10001), /диапазон/);
    let csv = '';
    for await (const chunk of spool.export('csv')) csv += chunk;
    assert.match(csv, /"Источник: First"\r\n"Номер","city"\r\n"7978000","One"\r\n"7978000","One"/u);
    assert.match(csv, /"Источник: Second"/u);
  } finally {
    await spool.close();
  }
});

test('disk search rejects malformed worker replies before exposing them to callers', () => {
  assert.throws(() => decodeResult('summary', { recordCount: 2, sources: [null] }), /summary/);
  assert.throws(() => decodeResult('columns', ['id', 7]), /columns/);
  assert.throws(() => decodeResult('append', false), /append/);
  assert.throws(() => decodeResult('read', [[['name', 123]]]), /read/);
});

test('disk exports align sparse rows across batches and never use inherited labels', async t => {
  const spool = await SearchResultSpool.create();
  t.after(() => spool.close());
  const row = (fields: Record<string, string>) => ({ field_labels: {}, object_data: { source_name: 'a', fields } });
  await spool.append([row({ constructor: 'one', hidden: '  ' })]);
  await spool.append([row({ toString: 'two, "quoted"' })]);
  const csv = (await Array.fromAsync(spool.export('csv'))).join('');
  assert.equal(csv, '\uFEFF"Источник: a"\r\n"constructor","toString"\r\n"one",""\r\n"","two, ""quoted"""\r\n\r\n');
  const txt = (await Array.fromAsync(spool.export('txt'))).join('');
  assert.equal(txt, 'Источник: a\n\n\nconstructor = one\n\ntoString = two, "quoted"\n\n\n');
});

test('a rejected SQLite batch leaves rows, labels, suggestions and column order unchanged', async t => {
  const spool = await SearchResultSpool.create();
  t.after(() => spool.close());
  const row = (fields: Record<string, string>) => ({ field_labels: {}, object_data: { source_name: 'a', fields } });
  await spool.append([row({ city: 'One' })]);
  const before = await spool.summary();
  const db = new DatabaseSync(spool.filename);
  try {
    db.exec(`CREATE TRIGGER reject_second BEFORE INSERT ON results WHEN NEW.position = 2
      BEGIN SELECT RAISE(ABORT, 'batch failure'); END`);
    await assert.rejects(spool.append([
      { field_labels: { city: 'Changed' }, object_data_base: { name_table: 'a', name: 'Changed', info: '', type: '', country: '', count: '', relevance_date: '', trust: '' } },
      { field_labels: {}, object_add_search: { item: [{ key: 'fio', value: 'Changed' }] } },
      row({ partial: 'staged' }), row({ city: 'rejected' }),
    ]), /batch failure/);
    assert.deepEqual(await spool.summary(), before);
    assert.deepEqual(await spool.read('a', 0, 10), [[['city', 'One']]]);
    db.exec('DROP TRIGGER reject_second');
    await spool.append([row({ city: 'Two' })]);
    assert.deepEqual(await spool.read('a', 1, 1), [[['city', 'Two']]]);
    assert.doesNotMatch((await Array.fromAsync(spool.export('csv'))).join(''), /partial|Changed/);
  } finally { db.close(); }
});

test('malformed stored fields are rejected at the worker boundary', async t => {
  const spool = await SearchResultSpool.create();
  t.after(() => spool.close());
  await spool.append([{ field_labels: {}, object_data: { source_name: 'a', fields: { city: 'One' } } }]);
  const db = new DatabaseSync(spool.filename);
  try { db.prepare('UPDATE results SET fields = ?').run('[["city",7]]'); }
  finally { db.close(); }
  await assert.rejects(spool.read('a', 0, 1), /Invalid/);
});

test('an export stops at the record count observed when streaming started', async t => {
  const spool = await SearchResultSpool.create();
  t.after(() => spool.close());
  const row = (city: string) => ({ field_labels: {}, object_data: { source_name: 'a', fields: { city } } });
  await spool.append([row('original')]);
  const stream = spool.export('txt');
  assert.match(String((await stream.next()).value), /Источник/);
  await spool.append([row('later')]);
  assert.equal((await Array.fromAsync(stream)).join(''), 'city = original\n\n\n');
  assert.equal((await spool.summary()).recordCount, 2);
});
