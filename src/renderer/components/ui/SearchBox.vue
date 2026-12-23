<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { Search, X, type LucideIcon } from 'lucide-vue-next';
import IconButton from './IconButton.vue';

defineOptions({ inheritAttrs: false });
defineProps<{ label: string; icon?: LucideIcon; compact?: boolean; disabled?: boolean }>();
const value = defineModel<string>({ required: true });
const input = useTemplateRef('input');

function clear() {
  value.value = '';
  input.value?.focus();
}
defineExpose({ focus: () => input.value?.focus() });
</script>

<template>
  <div class="search-box" :class="{ 'compact': compact }">
    <component :is="icon ?? Search" aria-hidden="true" class="search-icon" />
    <input ref="input" v-model="value" type="search" autocomplete="off" class="mx-input"
      :disabled="disabled" :aria-label="label" :placeholder="label" v-bind="$attrs" />
    <IconButton v-if="value" :icon="X" :label="'Очистить ' + label.toLowerCase()"
      compact :disabled="disabled" @click="clear" />
  </div>
</template>

<style scoped>
.search-box { display: flex; align-items: center; position: relative; min-width: 0; }
.search-icon { position: absolute; left: 13px; width: 17px; color: var(--mx-muted); pointer-events: none; }
.search-box:focus-within .search-icon { color: var(--mx-accent); }
.mx-input { padding-inline: 40px; }
.mx-input::-webkit-search-cancel-button { display: none; }
.mx-icon-button { position: absolute; right: 5px; }
.compact .mx-input { min-height: 36px; padding-block: 6px; font-size: 13px; }
</style>
