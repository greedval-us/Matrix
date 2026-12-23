import type { BatchObserver } from '../BatchProgress';
import { errorMessage } from '../../utils/errorMessage.ts';
import { getExportFormat } from '../export/exportFormats.ts';
import { safeFileName } from '../../utils/searchQuery.ts';
import { createResultAccumulator } from './resultAccumulator.ts';
import { withSearchClient } from './searchSession.ts';
import { describeSearchCoverage, getSearchCoverage } from '../../utils/searchCoverage.ts';
import type { SearchField, TabId } from '../../../shared/ipc/search';
import type { SearchClient } from '../SearchService.ts';
import type { FileService } from '../FileService.ts';
import type { FileFormat } from '../export/exportFormats.ts';
import type { ParsedResult } from './resultAccumulator.ts';

interface BatchSearchOptions {
  id: TabId;
  queries: string[];
  field: SearchField;
  formats: string[];
  folder: string;
  searchService: Omit<SearchClient, 'cancelSearch'>;
  fileService: Pick<FileService, 'writeFile'>;
  exportResults(data: ParsedResult[], format: FileFormat): Promise<string | Uint8Array>;
  isCancelled(): boolean;
  progress?: BatchObserver;
  onLog(message: string): void;
}

export async function runBatchSearch({
  id,
  queries,
  field,
  formats,
  folder,
  searchService,
  fileService,
  exportResults,
  isCancelled,
  onLog,
  progress,
}: BatchSearchOptions) {
  await withSearchClient(
    searchService,
    id,
    async () => {
      for (const [index, value] of queries.entries()) {
        if (isCancelled()) break;
        onLog('Запрос ' + (index + 1) + ' из ' + queries.length);
        try {
          const accumulator = createResultAccumulator({ deduplicate: false });
          const results: ParsedResult[] = [];
          let recordCount = 0;
          const response = await searchService.search(
            id,
            { [field]: value },
            {
              onChunk(chunk) {
                results.push(...accumulator.append(chunk));
                recordCount += chunk.filter((item) => item.object_data).length;
              },
            },
          );
          if (isCancelled() || response.meta?.cancelled) break;
          const coverage = getSearchCoverage(response.meta);
          const notice = describeSearchCoverage(coverage);
          const countInNotice =
            coverage.hitStatus === 'limited' && coverage.returned === BigInt(recordCount);
          const count = countInNotice ? '' : `Получено записей: ${recordCount}`;
          onLog([count, notice].filter(Boolean).join(' · '));
          for (const formatId of formats) {
            if (isCancelled()) break;
            const format = getExportFormat(formatId);
            const fileName =
              index + 1 + '-' + safeFileName(value, 'result') + '.' + format.extension;
            const content = await exportResults(results, format.fsFormat);
            if (isCancelled()) break;
            await fileService.writeFile(content, folder + '/' + fileName);
            progress?.fileSaved();
            onLog('Сохранено: ' + fileName);
          }
          if (!isCancelled()) progress?.itemFinished(notice ? 'partial' : 'success');
        } catch (error) {
          if (isCancelled()) break;
          progress?.itemFinished('failed');
          onLog('Ошибка запроса ' + (index + 1) + ': ' + errorMessage(error));
        }
      }
      onLog(
        isCancelled() ? 'Поиск остановлен. Готовые файлы сохранены.' : 'Пакетный поиск завершён.',
      );
    },
    { onCleanupError: (error) => onLog('Не удалось закрыть соединение: ' + errorMessage(error)) },
  );
}
