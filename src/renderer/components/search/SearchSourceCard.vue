<script setup lang="ts">
import { computed } from 'vue';
import { Database, Bookmark, Check } from 'lucide-vue-next';
import { SOURCE_AVAILABLE_TRUST, formatResultCount } from '../../constants/resultPresentation.ts';
import { nonEmptyResultFields } from '../../../shared/utils/resultFields.ts';

import ResultCopyButton from './ResultCopyButton.vue';
import SearchRecordTable from './SearchRecordTable.vue';
import type { SearchSource } from '../../utils/searchResults';

const props = withDefaults(defineProps<{
  base: SearchSource;
  active?: boolean;
  tabular?: boolean;
  saved?: boolean;
  saving?: boolean;
  copied?: string;
  start?: number;
  end?: number;
  expanded?: boolean;
  continuation?: boolean;
  recordOffset?: number;
  recordCount?: number;
  hideSave?: boolean;
  fieldLabel: (key: string) => string;
}>(), { copied: '', start: 0, recordOffset: 0 });
const emit = defineEmits<{ save: [base: SearchSource]; copy: [value: string]; 'toggle-details': [expanded: boolean] }>();
const first = computed(() => props.start === 0 && !props.continuation);
const last = computed(() => props.end === undefined || props.end === props.base.data.length);
const visibleData = computed(() => props.base.data.slice(props.start, props.end)
  .map(nonEmptyResultFields));

function toggleDetails(event: Event) {
  if (!(event.currentTarget instanceof HTMLDetailsElement)) return;
  if (event.currentTarget.open !== props.expanded) emit('toggle-details', event.currentTarget.open);
}
</script>

<template>
  <component
    :is="first ? 'article' : 'div'"
    :data-base-name="first ? base.name : undefined"
    :class="[
      'mx-panel search-source-card',
      { 'search-source-start': first, 'search-source-end': last },
      active ? '!border-matrix-accent/60' : '',
    ]"
  >
    <header v-if="first" class="search-source-header flex items-start justify-between gap-3 px-4 py-3">
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2.5">
          <span class="flex h-9 w-9 items-center justify-center rounded-xl bg-matrix-accent/10"
            ><Database aria-hidden="true" class="h-4 w-4 text-matrix-accent"
          /></span>
          <h3 class="break-words text-base font-semibold tracking-tight">{{ base.name }}</h3>
          <span class="mx-badge">{{ formatResultCount(recordCount ?? base.data.length) }}</span>
        </div>
        <p
          v-if="base.type_sources || base.country || base.relevance_date"
          class="mt-1 pl-[46px] text-xs text-matrix-muted"
        >
          {{ [base.type_sources, base.country, base.relevance_date].filter(Boolean).join(' · ') }}
        </p>
      </div>
      <button
        v-if="!hideSave"
        class="mx-icon-button"
        :disabled="saving"
        :aria-label="'Сохранить источник ' + base.name + ' в заметки'"
        :title="saved ? 'Сохранено в заметки' : 'Сохранить в заметки'"
        @click="emit('save', base)"
      >
        <Check
          aria-hidden="true"
          v-if="saved"
          class="h-4 w-4 text-matrix-accent"
        /><Bookmark aria-hidden="true" v-else class="h-4 w-4" />
      </button>
    </header>
    <details
      v-if="first && (base.info || base.count || base.trust)"
      :open="expanded"
      class="search-source-details border-t border-matrix-border px-4 py-2 text-xs text-matrix-muted"
      @toggle="toggleDetails"
    >
      <summary class="cursor-pointer text-matrix-muted">Об источнике</summary>
      <p class="mt-2 whitespace-pre-wrap leading-6">{{ base.info }}</p>
      <p v-if="base.count" class="mt-1">Записей в источнике: {{ formatResultCount(base.count) }}</p>
      <p v-if="base.trust">Доступность: {{ base.trust === SOURCE_AVAILABLE_TRUST ? 'Доступна' : 'Недоступна' }}</p>
    </details>
    <SearchRecordTable v-if="tabular && visibleData.length" :source="base.name" :rows="visibleData"
      :offset="recordOffset + start" :field-label="fieldLabel" :copied="copied" @copy="emit('copy', $event)" />
    <div v-else-if="visibleData.length" :class="['divide-y divide-matrix-border', { 'border-t border-matrix-border': first }]">
      <div v-for="(fields, index) in visibleData" :key="index"
        :data-record-number="recordOffset + start + index + 1" class="px-4 py-3">
        <p class="mx-eyebrow mb-3">Запись {{ recordOffset + start + index + 1 }}</p>
        <dl class="mx-record grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-[minmax(92px,30%)_minmax(0,1fr)]">
          <template v-for="([key, value], fieldIndex) in fields" :key="fieldIndex">
            <dt class="pt-1.5">{{ fieldLabel(key) }}</dt>
            <dd class="group flex min-w-0 items-start gap-3 text-sm">
              <span class="min-w-0 flex-1 py-0.5">{{ value }}</span>
              <ResultCopyButton :label="fieldLabel(key)" :copied="copied === value" @click="emit('copy', value)" />
            </dd>
          </template>
        </dl>
      </div>
    </div>
  </component>
</template>

<style scoped>
.search-source-card { overflow: hidden; border-radius: var(--mx-radius-panel); }
.search-source-card:not(.search-source-start) { border-top-left-radius: 0; border-top-right-radius: 0; }
.search-source-card:not(.search-source-end) { border-bottom-left-radius: 0; border-bottom-right-radius: 0; border-bottom-width: 0; }
.search-source-card:not(.search-source-start), .search-source-card:not(.search-source-end) { box-shadow: none; }
.search-source-header { background: rgb(var(--mx-raised-rgb) / 0.24); }
.search-source-details { background: rgb(var(--mx-raised-rgb) / 0.14); }
.mx-record dd { border-radius: 6px; padding-inline: 5px; transition: background var(--mx-motion-fast); }
.mx-record dd:is(:hover, :focus-within) { background: rgb(var(--mx-accent-rgb) / .06); }
.mx-record dd:not(:hover, :focus-within) button { opacity: .65; }
</style>
