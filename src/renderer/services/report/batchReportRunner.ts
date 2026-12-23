import type { ReportCollector, Report } from './reportTypes';
import { errorMessage } from '../../utils/errorMessage.ts';
import { createBatchReportWriter, type BatchOutput } from './batchReportWriter.ts';
import type { SearchField } from '../../../shared/ipc/search';
import {
  canonicalizeReportIdentifier,
  getReportSeedQuery,
  reportIdentifierKey,
} from '../../../shared/utils/reportIdentifiers.ts';

export type { ReportCollector, Report };

export function prepareBatchReportSeeds(field: SearchField, queries: string[]) {
  const seeds = [];
  const seen = new Set<string>();
  let duplicates = 0;
  let invalid = 0;
  for (const rawValue of queries) {
    const value = canonicalizeReportIdentifier(field, rawValue);
    if (!value) {
      invalid++;
      continue;
    }
    const fingerprint = reportIdentifierKey(field, value);
    if (seen.has(fingerprint)) {
      duplicates++;
      continue;
    }
    seen.add(fingerprint);
    seeds.push({ value, query: getReportSeedQuery({ [field]: value }) });
  }
  return { seeds, duplicates, invalid };
}

type Seed = ReturnType<typeof prepareBatchReportSeeds>['seeds'][number];

interface BatchOptions extends BatchOutput {
  seeds: readonly Seed[];
  isCancelled(): boolean;
  onLog(message: string): void;
  onActiveService?(service: ReportCollector | null): void;
  createService(): ReportCollector;
}

function aggregateSummary(count: number) {
  return count ? ` · сводок сервера: ${count}` : '';
}

async function collectSeed(seed: Seed, { createService, onActiveService, onLog }: BatchOptions) {
  const service = createService();
  onActiveService?.(service);
  try {
    return await service.collect({
      seedQuery: seed.query,
      onProgress({ type, stats }) {
        if (type !== 'query-completed') return;
        onLog(`Проверено запросов: ${stats.queries} · записей: ${stats.records}${aggregateSummary(stats.aggregates)}`);
      },
    });
  } finally { onActiveService?.(null); }
}

function logSaved(name: string, report: Report, log: BatchOptions['onLog']) {
  const records = report.stats.records || report.records.length;
  const aggregates = report.stats.aggregates || report.aggregates.length;
  log(`Сохранено: ${name} · уникальных записей: ${records}${aggregateSummary(aggregates)}`);
  if (!report.complete) log('Отчёт частичный: полнота сбора не подтверждена. Ограничения указаны в документе.');
}

export async function runBatchReports(options: BatchOptions) {
  const { seeds, isCancelled, onLog } = options;
  const write = createBatchReportWriter(options);
  let stopped = false;
  for (const [index, seed] of seeds.entries()) {
    if (isCancelled()) break;
    const sequence = index + 1;
    onLog(`Отчёт ${sequence} из ${seeds.length}: ${seed.value}`);
    let report: Report;
    try { report = await collectSeed(seed, options); }
    catch (error) {
      if (!isCancelled()) onLog(`Ошибка отчёта ${sequence}: ${errorMessage(error)}`);
      continue;
    }

    stopped = report.cancelled || isCancelled();
    if (stopped && !report.records.length && !report.aggregates.length) {
      onLog('Текущий отчёт остановлен до получения данных. Файл не создан.');
      break;
    }
    try { logSaved(await write(report, sequence), report, onLog); }
    catch (error) { onLog(`Не удалось сохранить отчёт ${sequence}: ${errorMessage(error)}`); }
    if (stopped) break;
  }
  onLog(stopped || isCancelled()
    ? 'Сбор отчётов остановлен. Готовые документы остаются в выбранной папке.'
    : 'Сбор отчётов завершён.');
}
