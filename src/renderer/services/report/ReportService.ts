import { errorMessage } from '../../utils/errorMessage.ts';
import type { CollectionOptions, Report, ReportCollector } from './reportTypes';
import { SearchService, type SearchClient } from '../SearchService.ts';
import { withSearchClient } from '../search/searchSession.ts';
import { createMonotonicIdGenerator } from '../../utils/monotonicId.ts';
import { getFileApi } from '../../infrastructure/desktopApi.ts';
import { SERVER_CONFIG_LIMITS } from '../../../shared/constants/serverConfig.ts';
import { getReportSeedQuery } from '../../../shared/utils/reportIdentifiers.ts';
import { collectReport } from './collectReport.ts';

const nextReportId = createMonotonicIdGenerator();
const WORD_FILTERS = Object.freeze([{ name: 'Документ Word', extensions: ['docx'] }]);

interface ReportDependencies {
  searchService?: SearchClient;
  collect?: typeof collectReport;
  createId?: typeof nextReportId;
}

// One service owns one isolated report session. Ordinary search uses its own client.
export class ReportService implements ReportCollector {
  private readonly searchService: SearchClient;
  private readonly collectReport: typeof collectReport;
  private readonly createId: typeof nextReportId;
  private operation: { id: string; cancelled: boolean } | null = null;

  constructor({
    searchService = new SearchService(),
    collect = collectReport,
    createId = nextReportId,
  }: ReportDependencies = {}) {
    this.searchService = searchService;
    this.collectReport = collect;
    this.createId = createId;
  }

  async collect(
    { seedQuery, onProgress, limits }: CollectionOptions = { seedQuery: {} },
  ): Promise<Report> {
    if (this.operation) throw new Error('Сбор отчёта уже выполняется.');
    const originalSeed = { ...seedQuery };
    getReportSeedQuery(originalSeed);
    const operation = { id: `report-${this.createId()}`, cancelled: false };
    this.operation = operation;
    const run = () =>
      this.collectReport({
        seedQuery: originalSeed,
        ...(limits && { limits }),
        ...(onProgress && { onProgress }),
        isCancelled: () => operation.cancelled,
        search: (query, options) => {
          if (operation.cancelled) return Promise.resolve({ meta: { cancelled: true } });
          return this.searchService.search(
            operation.id,
            {
              ...query,
              limit: SERVER_CONFIG_LIMITS.pageSize.max,
            },
            options,
          );
        },
      });
    try {
      let cleanupWarning = '';
      const report = await withSearchClient(this.searchService, operation.id, run, {
        onCleanupError(error) {
          cleanupWarning = `Не удалось закрыть подключение отчёта: ${errorMessage(error)}`;
        },
      });
      if (cleanupWarning) {
        report.complete = false;
        report.warnings.push(cleanupWarning);
      }
      return report;
    } catch (error) {
      if (!operation.cancelled) throw error;
      // Connection cancellation can precede collection. Build the normal cancelled snapshot.
      return await run();
    } finally {
      if (this.operation === operation) this.operation = null;
    }
  }

  cancel() {
    if (!this.operation) return;
    this.operation.cancelled = true;
    this.searchService.cancelSearch(this.operation.id);
  }
}

export async function saveReport(
  report: Report,
  { fileApi = getFileApi(), loadExporter = () => import('./reportExport.ts') } = {},
) {
  const { buildReportDocx, getReportFileName } = await loadExporter();
  const filePath = await fileApi.saveDialog(getReportFileName(report), [...WORD_FILTERS]);
  if (!filePath) return { cancelled: true, saved: false };
  const bytes = await buildReportDocx(report);
  const saved = await fileApi.write(filePath, bytes, true);
  if (saved === false) throw new Error('Не удалось сохранить отчёт.');
  return { cancelled: false, saved: true, filePath };
}
