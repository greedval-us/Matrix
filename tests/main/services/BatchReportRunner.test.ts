import { required } from './RendererFixtures.ts';
import { fixtureReport as report } from './ReportFixtures.ts';
import type { ReportSeed } from '../../../src/renderer/services/report/reportTypes';
import type { FileData } from '../../../src/shared/ipc/files';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  prepareBatchReportSeeds,
  inspectBatchReportSeeds,
  runBatchReports,
} from '../../../src/renderer/services/report/batchReportRunner.ts';

const seeds = prepareBatchReportSeeds('number', ['70000000000', '70000000001']).seeds;
type BatchOptions = Parameters<typeof runBatchReports>[0];

function options(overrides: Partial<BatchOptions> = {}) {
  const writes: { bytes: FileData; path: string }[] = [],
    logs: string[] = [];
  const input: BatchOptions = {
    seeds,
    folder: 'C:/reports',
    isCancelled: () => false,
    onLog: (message) => logs.push(message),
    fileService: {
      writeFile: async (bytes, path) => {
        assert.ok(path);
        writes.push({ bytes, path });
      },
    },
    buildDocument: async () => new Uint8Array([80, 75]),
    getFileName: () => 'Отчёт.docx',
    createService: () => ({ cancel() {}, collect: async () => report() }),
    ...overrides,
  };
  return { writes, logs, input };
}

test('batch report seeds canonicalize phone and document formatting while excluding masks and names', () => {
  const preview = inspectBatchReportSeeds('number', ['70000000000', '+7 (000) 000-00-00', '%', 'abc']);
  assert.deepEqual(preview, { count: 1, duplicates: 1, invalid: 2, firstInvalid: '%' });
  const phones = prepareBatchReportSeeds('number', [
    '70000000000',
    '+7 (000) 000-00-00',
    '%',
    '70000000001',
  ]);
  assert.equal(phones.seeds.length, 2);
  assert.equal(phones.duplicates, 1);
  assert.equal(phones.invalid, 1);
  assert.equal(prepareBatchReportSeeds('fio', ['Иванов Иван']).seeds.length, 0);
  assert.equal(prepareBatchReportSeeds('snils', ['123-456-789 01', '12345678901']).seeds.length, 1);
});

test('batch report writes exactly one DOCX per distinct seed with its own collector', async () => {
  let services = 0;
  const requests: ReportSeed[] = [];
  const { input, writes } = options({
    createService: () => {
      services++;
      return {
        cancel() {},
        collect: async ({ seedQuery }) => {
          requests.push(seedQuery);
          return report();
        },
      };
    },
  });
  await runBatchReports(input);
  assert.equal(services, 2);
  assert.deepEqual(
    requests,
    seeds.map((seed) => seed.query),
  );
  assert.deepEqual(
    writes.map(({ path }) => path),
    ['C:/reports/1-Отчёт.docx', 'C:/reports/2-Отчёт.docx'],
  );
  assert.ok(writes.every(({ bytes }) => bytes instanceof Uint8Array));
});

test('stopping a batch saves the received partial report and does not start the next seed', async () => {
  let cancelled = false,
    calls = 0;
  const { input, writes, logs } = options({
    isCancelled: () => cancelled,
    createService: () => ({
      cancel() {},
      collect: async () => {
        calls++;
        cancelled = true;
        return report({ cancelled: true, complete: false });
      },
    }),
  });
  await runBatchReports(input);
  assert.equal(calls, 1);
  assert.deepEqual(
    writes.map(({ path }) => path),
    ['C:/reports/1-частичный-Отчёт.docx'],
  );
  assert.ok(logs.some((line) => line.includes('Отчёт частичный')));
  assert.match(required(logs.at(-1)), /остановлен/);
});

test('a report stopped before receiving any data creates no document', async () => {
  const { input, writes, logs } = options({
    createService: () => ({
      cancel() {},
      collect: async () => report({ cancelled: true, complete: false, records: [] }),
    }),
  });
  await runBatchReports(input);
  assert.equal(writes.length, 0);
  assert.match(required(logs.at(-1)), /остановлен/);
});

test('stopping a batch preserves a report containing only server aggregates', async () => {
  let calls = 0;
  const { input, writes, logs } = options({
    createService: () => ({
      cancel() {},
      collect: async () => {
        calls++;
        return report({
          records: [],
          aggregates: [
            { id: 'aggregate-1', key: 'region', items: [{ value: 'Москва', count: 3 }] },
          ],
          stats: { records: 0, aggregates: 1 },
          cancelled: true,
          complete: false,
        });
      },
    }),
  });
  await runBatchReports(input);
  assert.equal(calls, 1);
  assert.deepEqual(
    writes.map(({ path }) => path),
    ['C:/reports/1-частичный-Отчёт.docx'],
  );
  assert.ok(logs.some((line) => line.includes('сводок сервера: 1')));
  assert.ok(!logs.some((line) => line.includes('Файл не создан')));
});

test('failed report collection is logged and remaining seeds still run', async () => {
  let calls = 0;
  const { input, writes, logs } = options({
    createService: () => ({
      cancel() {},
      collect: async () => {
        if (++calls === 1) throw new Error('offline');
        return report();
      },
    }),
  });
  await runBatchReports(input);
  assert.equal(calls, 2);
  assert.deepEqual(
    writes.map(({ path }) => path),
    ['C:/reports/2-Отчёт.docx'],
  );
  assert.ok(logs.some((line) => line.includes('Ошибка отчёта 1: offline')));
});

test('batch keeps the DOCX extension and complete Unicode characters in exporter filenames', async () => {
  const fileName = `Отчёт Matrix ${'😀'.repeat(80)}.docx`;
  const { input, writes } = options({ seeds: seeds.slice(0, 1), getFileName: () => fileName });
  await runBatchReports(input);
  assert.equal(required(writes[0]).path, `C:/reports/1-${fileName}`);
  assert.ok(required(writes[0]).path.endsWith('.docx'));
});

test('collector construction failure is isolated and the next collector is released exactly once', async () => {
  let attempts = 0;
  const active: boolean[] = [];
  const { input, logs, writes } = options({
    createService() {
      if (++attempts === 1) throw new Error('service unavailable');
      return { cancel() {}, collect: async () => report() };
    },
    onActiveService: service => active.push(Boolean(service)),
  });
  await runBatchReports(input);
  assert.deepEqual(active, [true, false]);
  assert.match(logs.join(' '), /Ошибка отчёта 1: service unavailable/);
  assert.deepEqual(writes.map(file => file.path), ['C:/reports/2-Отчёт.docx']);
});

test('a failed document write is logged and does not renumber subsequent reports', async () => {
  const paths: string[] = [];
  const { input, logs } = options({
    fileService: { writeFile: async (_bytes, path) => {
      assert.ok(path);
      paths.push(path);
      if (paths.length === 1) throw new Error('disk full');
    } },
  });
  await runBatchReports(input);
  assert.deepEqual(paths, ['C:/reports/1-Отчёт.docx', 'C:/reports/2-Отчёт.docx']);
  assert.match(logs.join(' '), /Не удалось сохранить отчёт 1: disk full/);
  assert.equal(logs.filter(line => line.startsWith('Сохранено')).length, 1);
});

test('the default writer builds a DOCX lazily and logs only completed queries', async () => {
  const { input, writes, logs } = options({
    seeds: seeds.slice(0, 1),
    createService: () => ({
      cancel() {},
      async collect({ onProgress }) {
        const result = report();
        const { stats, graph, warnings } = result;
        onProgress?.({ type: 'started', stats, graph, warnings });
        onProgress?.({ type: 'query-completed', stats, graph, warnings });
        return result;
      },
    }),
  });
  delete input.buildDocument;
  delete input.getFileName;
  await runBatchReports(input);
  const file = required(writes[0]);
  assert.match(file.path, /^C:\/reports\/1-.+\.docx$/);
  assert.ok(file.bytes instanceof Uint8Array);
  assert.deepEqual([...file.bytes.slice(0, 4)], [80, 75, 3, 4]);
  assert.deepEqual(logs.filter(line => line.startsWith('Проверено')), ['Проверено запросов: 1 · записей: 1']);
});
