<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { Activity, RefreshCw } from 'lucide-vue-next';
import SectionTitle from '../components/ui/SectionTitle.vue';
import PageHeading from '../components/ui/PageHeading.vue';
import { formatIndexStatus, useIndexStatus, PERCENT_COMPLETE } from '../composables/useIndexStatus.ts';
import { useSearchStore } from '../stores/searchStore.ts';

const { status, config, loading, error, progress, refresh, start, stop } = useIndexStatus({ searchAPI: useSearchStore() });
onMounted(start);
onBeforeUnmount(stop);
</script>

<template>
  <div class="mx-page mx-auto max-w-4xl">
    <PageHeading title="Состояние системы">
      <button class="mx-button" :disabled="loading" @click="refresh">
        <RefreshCw aria-hidden="true" class="h-4 w-4" :class="{ 'animate-spin': loading }" />
        Обновить
      </button>
    </PageHeading>
    <section class="mx-panel overflow-hidden" aria-labelledby="index-title">
      <div class="mx-panel-body">
        <div class="flex items-center justify-between gap-4">
          <div>
            <SectionTitle id="index-title" :icon="Activity" title="Поисковый индекс" />
            <p v-if="status || !error" class="mt-1 text-sm text-matrix-muted">
              {{ status ? formatIndexStatus(status.status) : 'Проверяем состояние…' }}
            </p>
          </div>
          <strong v-if="status" class="text-3xl font-semibold tabular-nums text-matrix-accent">
            {{ progress.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) }}%
          </strong>
        </div>
        <p v-if="error" role="alert" class="mx-alert mt-4">{{ error }}</p>
        <template v-if="status">
          <div class="mt-5 h-2 overflow-hidden rounded-full bg-matrix-border" role="progressbar"
            aria-label="Готовность индекса" :aria-valuenow="progress" :aria-valuemin="0" :aria-valuemax="PERCENT_COMPLETE">
            <div class="h-full rounded-full bg-matrix-accent transition-[width] duration-300"
              :style="{ width: progress + '%' }"></div>
          </div>
          <div class="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-matrix-muted">
            <span>Части индекса <strong class="font-medium">{{ status.indexed_shards }} / {{ status.total_shards }}</strong></span>
            <span v-if="status.updated_at">Обновлено {{ status.updated_at }}</span>
          </div>
          <p v-if="progress < PERCENT_COMPLETE" class="mx-warning mt-4 text-sm">
            Для поиска доступны только готовые части индекса.
          </p>
        </template>
      </div>
      <dl v-if="config" class="mx-panel-body grid gap-4 border-t border-matrix-border text-sm sm:grid-cols-2">
        <div>
          <dt class="text-xs text-matrix-muted">Сервер поиска</dt>
          <dd class="mt-1 break-all font-medium">{{ config.endpoint || 'Не настроен' }}</dd>
        </div>
        <div>
          <dt class="text-xs text-matrix-muted">Ключ доступа</dt>
          <dd class="mt-1 font-medium">{{ config.hasApiKey ? 'API-ключ настроен' : 'Требуется API-ключ' }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>
