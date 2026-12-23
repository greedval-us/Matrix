<script setup lang="ts">
import { computed, shallowRef, useTemplateRef } from 'vue';
import { SlidersHorizontal, Zap } from 'lucide-vue-next';
import { DEFAULT_SEARCH_FIELD, type SearchField } from '../../../shared/constants/searchItems.ts';
import { SEARCH_FIELD_OPTIONS } from '../../constants/searchFields.ts';
import SectionTitle from '../ui/SectionTitle.vue';
import SearchBox from '../ui/SearchBox.vue';

const emit = defineEmits<{ open: [key: SearchField, value: string, run: boolean] }>();
const query = shallowRef('');
const type = shallowRef<SearchField>(DEFAULT_SEARCH_FIELD);
const field = computed(() => SEARCH_FIELD_OPTIONS.find(option => option.type === type.value));
const input = useTemplateRef('input');

function openSearch(run: boolean) {
  const value = query.value.trim();
  if (run && !value) {
    input.value?.focus();
    return;
  }
  emit('open', type.value, value, run);
}
</script>

<template>
  <form class="quick-search mx-panel" role="search" aria-label="Быстрый поиск" @submit.prevent="openSearch(true)">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <SectionTitle :icon="Zap" title="Быстрый поиск" />
      <button type="button" class="mx-text-action" @click="openSearch(false)">
        <SlidersHorizontal aria-hidden="true" class="h-4 w-4" />Расширенный поиск
      </button>
    </div>
    <div class="query-line">
      <div class="relative flex items-center">
        <component v-if="field" :is="field.icon" aria-hidden="true" class="pointer-events-none absolute left-3 h-4 w-4 text-matrix-accent" />
        <select v-model="type" aria-label="Поле быстрого поиска" class="mx-input !pl-9" @change="input?.focus()">
          <option v-for="option in SEARCH_FIELD_OPTIONS" :key="option.type" :value="option.type">{{ option.label }}</option>
        </select>
      </div>
      <SearchBox ref="input" required v-model="query" label="Запрос" :placeholder="type === 'number' ? '8–15 цифр без пробелов и знаков' : field?.placeholder" />
      <button class="mx-button mx-button-primary" type="submit">
        Найти <kbd class="ml-2 rounded-md bg-matrix-on-accent/15 px-1.5 py-0.5 text-xs">Enter</kbd>
      </button>
    </div>
  </form>
</template>

<style scoped>
.quick-search { container-type: inline-size; }
.query-line { display: grid; grid-template-columns: 172px minmax(0, 1fr) auto; gap: 10px; }
@container (max-width: 620px) {
  .query-line { grid-template-columns: minmax(0, 1fr) auto; }
  .query-line > :first-child { grid-column: 1 / -1; }
}
</style>
