import { errorMessage } from '../utils/errorMessage.ts';
import { computed, readonly, shallowRef } from 'vue';
import { getSearchApi } from '../infrastructure/desktopApi.ts';
import type { IndexStatus, PublicConfig } from '../../shared/ipc/search';
import type { DesktopApi } from '../../shared/ipc/desktop';

export const STATUS_POLL_INTERVAL_MS = 15_000;
export const PERCENT_COMPLETE = 100;

const indexStatusLabels = new Map([
  ['ready', 'Готов к поиску'],
  ['completed', 'Готов к поиску'],
  ['not_started', 'Индексация ещё не началась'],
  ['pending', 'Ожидает индексации'],
  ['running', 'Идёт индексация'],
  ['paused', 'Индексация приостановлена'],
  ['failed', 'Ошибка индексации'],
]);

export function formatIndexStatus(status: string) {
  return indexStatusLabels.get(status) || status || 'Нет данных';
}

type IntervalHandle = number | ReturnType<typeof setInterval>;

interface Dependencies {
  searchAPI?: Pick<DesktopApi['searchAPI'], 'getConfig' | 'getIndexStatus'>;
  scheduler?: {
    setInterval(callback: () => void, delay: number): IntervalHandle;
    clearInterval(handle: IntervalHandle): void;
  };
}

export function useIndexStatus({
  searchAPI = getSearchApi(),
  scheduler = globalThis,
}: Dependencies = {}) {
  const status = shallowRef<IndexStatus | null>(null);
  const config = shallowRef<PublicConfig | null>(null);
  const loading = shallowRef(false);
  const error = shallowRef('');
  let timer: IntervalHandle | undefined;
  let active = true;
  let generation = 0;
  const progress = computed(() => {
    const value = Number(status.value?.progress_percent || 0);
    return Number.isFinite(value) ? Math.max(0, Math.min(value, PERCENT_COMPLETE)) : 0;
  });

  async function refresh() {
    if (!active || loading.value) return;
    const requestGeneration = generation;
    const isCurrent = () => active && requestGeneration === generation;
    loading.value = true;
    error.value = '';
    try {
      const nextConfig = await searchAPI.getConfig();
      if (!isCurrent()) return;
      config.value = nextConfig;
      const nextStatus = await searchAPI.getIndexStatus();
      if (isCurrent()) status.value = nextStatus;
    } catch (reason) {
      if (isCurrent()) {
        status.value = null;
        error.value = errorMessage(reason);
      }
    } finally {
      if (isCurrent()) loading.value = false;
    }
  }

  function start() {
    if (timer !== undefined) return;
    active = true;
    void refresh();
    timer = scheduler.setInterval(refresh, STATUS_POLL_INTERVAL_MS);
  }

  function stop() {
    active = false;
    generation += 1;
    if (timer !== undefined) scheduler.clearInterval(timer);
    timer = undefined;
    loading.value = false;
  }

  return {
    status: readonly(status),
    config: readonly(config),
    loading: readonly(loading),
    error: readonly(error),
    progress,
    refresh,
    start,
    stop,
  };
}
