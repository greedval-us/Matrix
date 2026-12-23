<script setup lang="ts">
import { useId } from 'vue';
import { Check, Moon, Sun, Search, Database, Settings2 } from 'lucide-vue-next';
import type { Appearance, Density } from '../../composables/useAppearance';

const selected = defineModel<Appearance>({ required: true });
defineProps<{ density: Density }>();
const group = useId();
const themes = [
  { id: 'light', label: 'Светлая', icon: Sun },
  { id: 'dark', label: 'Тёмная', icon: Moon },
] as const;
</script>

<template>
  <fieldset class="themes">
    <legend class="sr-only">Тема</legend>
    <label v-for="theme in themes" :key="theme.id" class="theme">
      <input v-model="selected" type="radio" class="sr-only" :name="group" :value="theme.id" />
      <span aria-hidden="true" class="mx-theme-preview" :data-appearance="theme.id" :data-density="density">
        <span class="rail">
          <Search :size="13" /><Database :size="13" /><Settings2 :size="13" />
        </span>
        <span class="sample">
          <span class="sample-heading"></span>
          <span v-for="n in 3" :key="n" class="sample-row"></span>
        </span>
      </span>
      <span class="flex items-center gap-2 px-1 py-0.5">
        <component :is="theme.icon" :size="16" aria-hidden="true" />{{ theme.label }}
        <Check v-if="selected === theme.id" :size="16" class="ml-auto text-matrix-accent" aria-hidden="true" />
      </span>
    </label>
  </fieldset>
</template>

<style scoped>
.themes { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-block: 16px; }
.theme {
  display: grid;
  gap: 8px;
  padding: 7px;
  border: 1px solid var(--mx-border);
  border-radius: 12px;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
  transition: border-color var(--mx-motion-fast), background var(--mx-motion-fast);
}
.theme:hover, .theme:has(:checked) { border-color: var(--mx-accent); }
.theme:has(:checked) { background: rgb(var(--mx-accent-rgb) / .06); }
.theme:has(:focus-visible) { outline: 2px solid var(--mx-accent); outline-offset: 2px; }
.mx-theme-preview { display: flex; align-items: stretch; border-radius: 7px; overflow: hidden; background: var(--mx-background); }
.rail { display: grid; gap: 10px; align-content: center; padding: 10px 14px; background: rgb(var(--mx-rail-rgb)); color: var(--mx-muted); }
.rail svg:first-child { color: var(--mx-accent); }
.sample { flex: 1; display: grid; margin: 12px; gap: 4px; transition: gap var(--mx-motion-standard); }
[data-density="comfortable"] .sample { gap: 9px; }
.sample-heading { width: 37%; height: 5px; border-radius: 3px; background: rgb(var(--mx-secondary-rgb)); margin: 2px 0 5px; }
.sample-row { display: flex; align-items: center; gap: 7px; padding: 6px 9px; border-radius: 4px; background: var(--mx-panel); }
.sample-row::before, .sample-row::after { content: ''; border-radius: 2px; height: 4px; background: var(--mx-border); }
.sample-row::before { width: 22%; background: var(--mx-accent); }
.sample-row::after { flex: 1; }
.sample-row:last-child::after { flex: 0 0 48%; }
</style>
