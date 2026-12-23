<script setup lang="ts">
import { computed } from 'vue';
import { X } from 'lucide-vue-next';
import { useSearchUIStore } from '../../stores/uistore/serchStoreUI';
import IconButton from '../ui/IconButton.vue';
import Hint from '../ui/Hint.vue';
import type { SearchField } from '../../../shared/ipc/search';
const props = defineProps<{ tabId: number }>();
const searchUI = useSearchUIStore();
const selectedFields = computed(() => Object.values(searchUI.getSelectedFields(props.tabId)));

function focusInput(row: Element) {
  row.querySelector('input')?.focus();
}

function updateValue(type: SearchField, event: Event) {
  if (event.target instanceof HTMLInputElement) searchUI.setFieldValue(props.tabId, type, event.target.value);
}
</script>

<template>
  <div>
    <TransitionGroup name="search-field" tag="div" class="space-y-3" @enter="focusInput">
      <div v-for="field in selectedFields" :key="field.type" class="space-y-1">
        <div class="flex items-center justify-between gap-2">
          <label :for="'search-' + tabId + '-' + field.type" class="text-[13px] font-medium text-matrix-secondary">{{
            searchUI.getFieldLabel(field.type)
          }}</label>
          <div class="flex items-center gap-1">
            <Hint :tooltip="searchUI.getHelp(field.type)" />
            <IconButton :icon="X" compact :label="'Удалить поле ' + searchUI.getFieldLabel(field.type)"
              @click="searchUI.toggleField(tabId, field.type)" />
          </div>
        </div>
        <input
          :id="'search-' + tabId + '-' + field.type"
          :value="field.value"
          type="text"
          autocomplete="off"
          class="mx-input search-value-input text-sm"
          :aria-invalid="Boolean(field.value && !field.valid)"
          v-bind="field.value && !field.valid ? { 'aria-describedby': 'format-help-' + tabId + '-' + field.type } : {}"
          :inputmode="
            ['number', 'passport', 'inn', 'snils', 'imei', 'imsi'].includes(field.type) ? 'numeric' : 'text'
          "
          :placeholder="field.placeholder"
          @input="updateValue(field.type, $event)"
        />
        <p
          v-if="field.value && !field.valid"
          :id="'format-help-' + tabId + '-' + field.type"
          class="mx-warning search-format-hint text-xs leading-5"
        >
          Проверьте формат: {{ field.placeholder }}
        </p>
      </div>
    </TransitionGroup>
    <p v-if="!selectedFields.length" class="text-xs leading-6 text-matrix-muted">
      Выберите одно или несколько полей выше.
    </p>
  </div>
</template>

<style scoped>
.search-value-input { min-height: calc(var(--mx-control-height) + 4px); }
.search-format-hint { padding: 8px 10px; border-radius: 9px; }
.search-field-enter-active { transition: opacity 180ms ease, transform 180ms ease; }
.search-field-leave-active { transition: opacity 100ms ease, transform 100ms ease; }
.search-field-enter-from, .search-field-leave-to { opacity: 0; transform: translateY(-4px); }
</style>
