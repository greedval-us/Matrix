<script setup lang="ts" generic="T extends string">
import { useId } from 'vue';
import type { LucideIcon } from 'lucide-vue-next';

defineProps<{
  label: string;
  name?: string;
  hideLabel?: boolean;
  options: readonly { value: T; icon: LucideIcon; label: string }[];
  modelValue: T;
}>();
defineEmits<{ 'update:modelValue': [value: T] }>();
const group = useId();
</script>

<template>
  <fieldset class="choice-row">
    <legend class="sr-only">{{ label }}</legend>
    <span v-if="!hideLabel" aria-hidden="true" class="text-sm font-medium text-matrix-secondary">{{ label }}</span>
    <div class="segments" :class="{ 'w-full': hideLabel }">
      <label v-for="option in options" :key="option.value" class="segment">
        <input type="radio" class="sr-only" :name="name ?? group" :value="option.value"
          :checked="modelValue === option.value" @change="$emit('update:modelValue', option.value)" />
        <component :is="option.icon" aria-hidden="true" class="h-4 w-4" />
        {{ option.label }}
      </label>
    </div>
  </fieldset>
</template>

<style scoped>
.choice-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.segments { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; padding: 3px; background: var(--mx-raised); border-radius: 10px; }
.segment {
  cursor: pointer;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  font-size: 13px;
  color: var(--mx-muted);
  border-radius: 8px;
  transition: color var(--mx-motion-fast), background var(--mx-motion-fast), box-shadow var(--mx-motion-fast);
}
.segment:hover:not(:has(:disabled)) { color: var(--mx-accent); }
.segment:has(:disabled) { cursor: default; opacity: .75; }
.segment:has(:checked) { color: rgb(var(--mx-strong-rgb)); background: var(--mx-panel); box-shadow: 0 1px 3px rgb(0 0 0 / .1); font-weight: 550; }
.segment:has(:checked) svg { color: var(--mx-accent); }
.segment:has(:focus-visible) { outline: 2px solid var(--mx-accent); }
</style>
