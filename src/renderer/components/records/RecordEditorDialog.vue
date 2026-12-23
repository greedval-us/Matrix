<script setup lang="ts">
import { controlValue } from '../../formEvents.ts';
import { computed, useId } from 'vue';
import type { Editor } from '../../services/records/recordEdit';
import { Save, SquarePen } from 'lucide-vue-next';
import DialogForm from '../ui/DialogForm.vue';
import AppDialog from '../ui/AppDialog.vue';
import { CONTROL_RECORD_FIELDS } from '../../../shared/constants/controlRecord.ts';

const props = withDefaults(defineProps<{ editor: Editor; busy?: boolean; error?: string }>(), { error: '' });
const emit = defineEmits<{ change: [key: string, value: string]; save: []; close: [] }>();
const formId = useId();
const fields = computed(() => CONTROL_RECORD_FIELDS.filter(field => field.key !== 'location' || Object.hasOwn(props.editor.values, field.key)));
function close() { if (!props.busy) emit('close'); }
function save() { if (!props.busy) emit('save'); }
</script>

<template>
  <AppDialog form-layout :icon="SquarePen" :title="editor.mode === 'create' ? 'Новая запись' : 'Редактировать запись'" :busy="busy" class="record-editor-dialog" @close="close">
    <DialogForm class="record-editor-form" :aria-busy="busy" v-bind="error ? { 'aria-describedby': `${formId}-error` } : {}" @submit="save">
      <p v-if="editor.mode === 'edit'" class="record-editor-id">ID записи: <span>{{ editor.rowId }}</span></p>
      <div class="record-editor-fields">
        <div v-for="(field, index) in fields" :key="field.key" class="record-editor-field"
          :class="{ 'record-editor-wide': field.type === 'textarea' && field.key !== 'date_of_birth' }">
          <label :for="`${formId}-${field.key}`" class="record-editor-label">{{ field.label }}</label>
          <textarea v-if="field.type === 'textarea'" :id="`${formId}-${field.key}`" :name="field.key" class="mx-input record-editor-textarea" :value="editor.values[field.key] ?? ''" :disabled="busy" :rows="field.key === 'date_of_birth' ? 1 : 3"
            @input="emit('change', field.key, controlValue($event))" />
          <select v-else-if="field.type === 'select'" :id="`${formId}-${field.key}`" :name="field.key"
            class="mx-input" :value="editor.values[field.key] ?? ''" :disabled="busy"
            @change="emit('change', field.key, controlValue($event))">
            <option v-for="value in field.options" :key="value" :value="value">{{ value }}</option>
          </select>
          <input v-else :id="`${formId}-${field.key}`" :name="field.key" class="mx-input" :type="field.type" :value="editor.values[field.key] ?? ''" :disabled="busy" :autofocus="index === 0" v-bind="field.type === 'date' ? { min: '1000-01-01', max: '9999-12-31' } : {}"
            @input="emit('change', field.key, controlValue($event))" />
        </div>
      </div>
      <template #message>
        <p v-if="error" :id="`${formId}-error`" class="mx-alert text-sm" role="alert">{{ error }}</p>
      </template>
      <template #actions>
        <kbd class="mr-auto text-xs text-matrix-muted">Ctrl + Enter</kbd>
        <button type="button" class="mx-button" :disabled="busy" @click="close">Отмена</button>
        <button type="submit" aria-keyshortcuts="Control+Enter" class="mx-button mx-button-primary" :disabled="busy"><Save aria-hidden="true" class="h-4 w-4" />{{ busy ? 'Сохраняем…' : 'Сохранить' }}</button>
      </template>
    </DialogForm>
  </AppDialog>
</template>

<style scoped>
.record-editor-dialog { max-width: 640px; }
.record-editor-id { color: var(--mx-muted); font-size: 12px; overflow-wrap: anywhere; }
.record-editor-id span { color: rgb(var(--mx-secondary-rgb)); }
.record-editor-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
.record-editor-field { min-width: 0; }
.record-editor-wide { grid-column: 1 / -1; }
.record-editor-label { display: block; margin-bottom: 5px; color: rgb(var(--mx-secondary-rgb)); font-size: 13px; font-weight: 550; }
.record-editor-textarea { display: block; min-height: 84px; resize: vertical; }
.record-editor-textarea[name="date_of_birth"] { min-height: 42px; }
@media (max-width: 560px) { .record-editor-fields { grid-template-columns: minmax(0, 1fr); } }
</style>
