<script setup lang="ts">
import type { Column, Filters } from '../../services/records/recordsTypes';
import { recordsErrorMessage } from '../../services/records/recordsOperationContext.ts';
import { computed, reactive, ref } from 'vue';
import DialogForm from '../ui/DialogForm.vue';
import { ListFilter, Check, RotateCcw } from 'lucide-vue-next';
import AppDialog from '../ui/AppDialog.vue';
import { CONTROL_FILTER_FIELDS, CONTROL_FILTER_MAX_LENGTH, CONTROL_LOCATIONS, normalizeControlFilters } from '../../../shared/constants/controlRecord.ts';

const props = defineProps<{ columns: Column[]; filters: Filters }>();
const emit = defineEmits<{ apply: [filters: Filters]; close: [] }>();
const draft = reactive({ ...props.filters });
const error = ref('');
const fields = computed(() => props.columns.filter(({ key }) => CONTROL_FILTER_FIELDS.includes(key)));
function apply() {
  try { emit('apply', normalizeControlFilters(draft)); }
  catch (reason) { error.value = recordsErrorMessage(reason); }
}
</script>

<template>
  <AppDialog form-layout :icon="ListFilter" title="Фильтры по столбцам" class="records-filters-dialog" @close="emit('close')">
    <DialogForm class="records-filter-form" @submit="apply">
      <div class="records-filter-grid">
        <label v-for="(column, index) in fields" :key="column.key">
          <span>{{ column.label }}</span>
          <select v-if="column.key === 'location'" v-model="draft.location" name="location" class="mx-input">
            <option value="">Все варианты</option>
            <option v-for="value in CONTROL_LOCATIONS" :key="value" :value="value">{{ value }}</option>
          </select>
          <input v-else :autofocus="index === 0" v-model="draft[column.key]" :name="column.key" class="mx-input" autocomplete="off"
            :type="column.key === 'date' ? 'date' : 'search'" :maxlength="CONTROL_FILTER_MAX_LENGTH"
            v-bind="column.key === 'date' ? { min: '1000-01-01', max: '9999-12-31' } : {}" />
        </label>
      </div>
      <template #message>
        <p v-if="error" role="alert" class="mx-alert text-sm">{{ error }}</p>
      </template>
      <template #actions>
        <button type="button" class="mx-button mr-auto" @click="emit('apply', {})"><RotateCcw :size="15" aria-hidden="true" />Сбросить фильтры</button>
        <button type="submit" aria-keyshortcuts="Control+Enter" class="mx-button mx-button-primary"><Check :size="16" aria-hidden="true" />Применить</button>
      </template>
    </DialogForm>
  </AppDialog>
</template>

<style scoped>
.records-filters-dialog { max-width: 730px; }
.records-filter-grid { display: grid; gap: 14px; }
.records-filter-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.records-filter-grid label { display: grid; gap: 6px; min-width: 0; color: rgb(var(--mx-secondary-rgb)); font-size: 13px; }
@media (max-width: 660px) { .records-filter-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
