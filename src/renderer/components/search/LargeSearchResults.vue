<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { useSearchWindow } from '../../composables/useSearchWindow.ts';
import { useSearchUIStore } from '../../stores/uistore/serchStoreUI.ts';
import SearchSourceCard from './SearchSourceCard.vue';
import { WINDOW_ROWS } from '../../utils/searchWindow.ts';
import type { SearchResultsState } from '../../composables/useSearchResults';

const props = defineProps<{
  tabId: number;
  tabular: boolean;
  state: SearchResultsState;
  viewport: HTMLElement | null;
}>();
const searchUI = useSearchUIStore();
const { fieldLabel, copyValue, copied } = props.state;
const list = useTemplateRef('list');
const before = useTemplateRef('before');
const after = useTemplateRef('after');
const {
  source, start, expanded, blocks, busy, error, jump, beforeAvailable, afterAvailable, load, jumpToRecord, showSource,
} = useSearchWindow(props, searchUI.readLargeResults, { list, before, after });

defineExpose({ showSource });
</script>

<template>
  <section v-if="source" class="space-y-3" aria-label="Результаты выбранного источника">
    <form v-if="source.recordCount > WINDOW_ROWS" class="flex flex-wrap items-center gap-2"
      @submit.prevent="jumpToRecord">
      <label class="text-xs text-matrix-muted" :for="`search-row-${tabId}`">Перейти к записи</label>
      <input :id="`search-row-${tabId}`" v-model="jump" class="mx-input !w-28 !py-2 text-xs"
        type="number" inputmode="numeric" min="1" :max="source.recordCount" required />
      <button type="submit" class="mx-button !py-2 text-xs" :disabled="busy">Перейти</button>
    </form>
    <div v-if="error" class="mx-alert text-sm" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="mx-button mt-2 !py-1.5 text-xs" @click="load(start)">Повторить</button>
    </div>
    <div ref="list" class="large-search-list">
      <div v-if="beforeAvailable" ref="before" class="h-2" aria-hidden="true" />
      <div v-for="{ position, base } in blocks" :key="`${source.source}:${position}`" :data-position="position"
      >
        <SearchSourceCard :tabular="tabular" :base="base" :continuation="position > 0" :record-offset="position"
          :record-count="source.recordCount" :expanded="expanded" :copied="copied" :field-label="fieldLabel"
          hide-save @copy="copyValue" @toggle-details="expanded = $event" />
      </div>
      <div v-if="afterAvailable" ref="after" class="h-2" aria-hidden="true" />
    </div>
  </section>
</template>

<style scoped>
.large-search-list { overflow-anchor: none; }
</style>
