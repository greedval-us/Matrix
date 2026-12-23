import { errorMessage } from '../../utils/errorMessage.ts';
import { DEFAULT_REPORT_LIMITS } from '../../../shared/constants/reportPolicy.ts';
import { normalizeReportSeed } from '../../../shared/utils/reportIdentifiers.ts';
import { getSearchCoverage } from '../../utils/searchCoverage.ts';
import { createReportAccumulator } from './reportAccumulator.ts';
import type { SearchMeta } from '../../../shared/ipc/search';
import type {
  CollectionOptions,
  Report,
  ReportProgress,
  ReportSeed,
  ReportSearchItem,
} from './reportTypes';

type Query = Report['queries'][number];
type Limits = NonNullable<CollectionOptions['limits']>;
interface Options extends Omit<CollectionOptions, 'seedQuery' | 'limits'> {
  // Raw fields can include aliases. Only normalized identifiers reach search.
  seedQuery: Record<string, string>;
  limits?: Partial<Record<keyof Limits, unknown>>;
  search(
    query: ReportSeed,
    options: { onChunk(items: ReportSearchItem[]): void },
  ): Promise<{ meta: SearchMeta }>;
  isCancelled?(): boolean;
}

function normalizedLimits(overrides: NonNullable<Options['limits']>) {
  function readLimit(key: keyof Limits) {
    const value = overrides[key] ?? DEFAULT_REPORT_LIMITS[key];
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
      throw new Error(`Лимит ${key} должен быть положительным целым числом.`);
    }
    return value;
  }
  return { maxQueries: readLimit('maxQueries'), maxRecords: readLimit('maxRecords') };
}

function inspectCompleteness(meta: SearchMeta, warn: (message: string) => void, queryId: string) {
  let partial = false;
  const issue = (message: string) => {
    partial = true;
    warn(`Запрос ${queryId}: ${message}`);
  };
  const { hitStatus, returned, total, reportedPartial, incompleteIndex, indexed, shards } =
    getSearchCoverage(meta);
  if (hitStatus === 'unknown') issue('сервер не подтвердил полноту выдачи.');
  if (hitStatus === 'limited')
    issue(
      `получено ${returned} из ${total} записей; API не поддерживает получение следующей страницы.`,
    );
  if (hitStatus === 'inconsistent') issue('сервер вернул несогласованные счётчики результатов.');
  if (reportedPartial) issue('сервер сообщил о частичной выдаче.');
  if (incompleteIndex) issue(`в выдаче учтено частей индекса: ${indexed} из ${shards}.`);
  return partial;
}

export async function collectReport({
  seedQuery,
  search,
  isCancelled = () => false,
  onProgress = () => {},
  limits = {},
}: Options): Promise<Report> {
  if (typeof search !== 'function')
    throw new TypeError('Не задана функция поиска для сбора отчёта.');
  const policy = normalizedLimits(limits);
  const seed = normalizeReportSeed(seedQuery);
  const createdAt = new Date().toISOString();
  const accumulator = createReportAccumulator(seed.query, policy.maxRecords);
  const queries: Query[] = [];
  const warnings = new Set<string>();
  let cancelled = false;
  const recordLimitWarning = `Достигнут лимит записей: ${policy.maxRecords}. Сбор остановлен, часть данных не вошла в отчёт.`;
  const warn = (message: string) => {
    warnings.add(message);
  };
  const stats = () => ({ queries: queries.length, ...accumulator.stats() });
  const progress = (type: ReportProgress['type'], query?: Query) =>
    onProgress({
      type,
      ...(query && { query }),
      stats: stats(),
      warnings: [...warnings],
      graph: accumulator.graph(),
    });

  for (const field of seed.invalidFields)
    warn(`Исходное поле «${field}» не использовано: требуется точный идентификатор без масок.`);
  progress('started');

  while (accumulator.pending) {
    if (isCancelled()) {
      cancelled = true;
      break;
    }
    if (queries.length >= policy.maxQueries) {
      warn(
        `Достигнут лимит запросов: ${policy.maxQueries}. Не все найденные идентификаторы проверены.`,
      );
      break;
    }
    if (accumulator.full) {
      warn(recordLimitWarning);
      break;
    }
    const request = accumulator.nextQuery();
    if (!request) break;
    const query: Query = {
      id: `query-${queries.length + 1}`,
      query: request,
      status: 'running',
      meta: {},
    };
    queries.push(query);
    progress('query-started', query);
    try {
      const response = await search(query.query, {
        onChunk(items) {
          if (query.status !== 'running' || !Array.isArray(items) || isCancelled()) return;
          for (const item of items) {
            if (isCancelled()) break;
            accumulator.append(item, query);
          }
          progress('query-progress', query);
        },
      });
      Object.assign(query.meta, response?.meta || {});
      if (isCancelled() || query.meta.cancelled) {
        query.status = 'cancelled';
        cancelled = true;
      } else
        query.status = inspectCompleteness(query.meta, warn, query.id) ? 'partial' : 'completed';
    } catch (error) {
      if (isCancelled()) {
        query.status = 'cancelled';
        cancelled = true;
      } else {
        query.status = 'failed';
        query.error = errorMessage(error);
        warn(`Запрос ${query.id} завершился с ошибкой: ${query.error}`);
      }
    }
    progress('query-completed', query);
    if (cancelled) break;
  }
  if (accumulator.overflowed) warn(recordLimitWarning);
  if (cancelled || isCancelled()) {
    cancelled = true;
    warn('Сбор отчёта остановлен пользователем. Уже полученные данные сохранены.');
  }
  const report = {
    seedQuery: seed.query,
    createdAt,
    queries,
    ...accumulator.data(),
    graph: accumulator.graph(),
    stats: stats(),
    warnings: [...warnings],
    complete: warnings.size === 0,
    cancelled,
  };
  progress('finished');
  return report;
}
