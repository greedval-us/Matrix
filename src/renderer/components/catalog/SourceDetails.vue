<script setup lang="ts">
import { computed } from 'vue';
import { Database } from 'lucide-vue-next';
import type { CatalogRow } from '../../../shared/ipc/search';
import { SEARCH_FIELDS } from '../../../shared/constants/searchItems.ts';
import { formatResultCount } from '../../constants/resultPresentation.ts';
import AppDialog from '../ui/AppDialog.vue';
import SourceTrust from './SourceTrust.vue';

const props = defineProps<{ row: CatalogRow }>();
defineEmits<{ close: [] }>();
const fields = computed(() => SEARCH_FIELDS.filter(({ type }) => {
  const key = `search_${type}` as const;
  return key !== 'search_date_of_birth' && props.row[key] === '1';
}));
</script>

<template>
  <AppDialog class="source-dialog" form-layout :icon="Database" title="Об источнике" @close="$emit('close')">
    <div class="source-content">
      <h3 class="text-lg font-semibold">{{ row.name || row.name_table }}</h3>
      <p v-if="row.info" class="mt-2 whitespace-pre-wrap text-sm leading-6 text-matrix-secondary">{{ row.info }}</p>
      <dl>
        <div><dt>Тип</dt><dd>{{ row.type || 'Не указан' }}</dd></div>
        <div><dt>Страна</dt><dd>{{ row.country || 'Не указана' }}</dd></div>
        <div><dt>Актуальность</dt><dd>{{ row.relevance_date || 'Не указана' }}</dd></div>
        <div><dt>Записей</dt><dd class="tabular-nums">{{ formatResultCount(row.count) }}</dd></div>
        <div><dt>Достоверность</dt><dd><SourceTrust :trust="row.trust" /></dd></div>
        <div v-if="row.updated_at"><dt>Обновлено</dt><dd>{{ row.updated_at }}</dd></div>
      </dl>
      <template v-if="fields.length">
        <h4 class="mb-2 text-sm font-medium">Поля поиска</h4>
        <ul class="flex flex-wrap gap-1.5">
          <li v-for="field in fields" :key="field.type" class="mx-badge">{{ field.label }}</li>
        </ul>
      </template>
    </div>
  </AppDialog>
</template>

<style scoped>
.source-dialog { max-width: 560px; }
.source-content { overflow-y: auto; padding: 18px 20px; overflow-wrap: anywhere; }
dl { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-block: 16px; padding: 14px; border-radius: 10px; background: var(--mx-raised); }
dt { font-size: 12px; color: var(--mx-muted); }
dd { margin-top: 4px; font-size: 14px; font-weight: 500; }
</style>
