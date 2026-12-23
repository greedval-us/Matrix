<script setup lang="ts">
import { computed, shallowRef, useId, useTemplateRef, watch } from 'vue';
import { CornerDownLeft } from 'lucide-vue-next';
import AppDialog from '../ui/AppDialog.vue';
import SearchBox from '../ui/SearchBox.vue';
import { useWorkspaceCommands, type WorkspaceCommand } from '../../composables/useWorkspaceCommands.ts';

const emit = defineEmits<{ close: [command?: WorkspaceCommand] }>();
const index = useWorkspaceCommands();
const query = shallowRef('');
const matches = computed(() => index.value.find(query.value));
const active = shallowRef(0);
const list = useTemplateRef('list');
const listId = useId();

watch(matches, () => {
  active.value = 0;
  list.value?.scrollTo({ top: 0 });
});

function move(step: number) {
  const length = matches.value.length;
  if (!length) return;
  active.value = (active.value + step + length) % length;
  list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' });
}

function choose(event: KeyboardEvent) {
  const command = matches.value[active.value];
  if (command && !event.isComposing) emit('close', command);
}
</script>

<template>
  <AppDialog class="quick-navigation" title="Быстрый переход" @close="emit('close')">
    <SearchBox v-model="query" label="Найти раздел, действие или вкладку" autofocus
      role="combobox" aria-autocomplete="list" aria-expanded="true" :aria-controls="listId"
      :aria-activedescendant="matches.length ? listId + '-' + active : undefined"
      @keydown.up.prevent="move(-1)" @keydown.down.prevent="move(1)"
      @keydown.enter.prevent="choose" @keydown.esc.prevent="emit('close')" />
    <ul :id="listId" ref="list" role="listbox" aria-label="Варианты перехода" class="command-list">
      <li v-for="(item, position) in matches" :key="item.id" :id="listId + '-' + position"
        role="option" :aria-selected="position === active" :title="item.label"
        @pointermove="active = position" @mousedown.prevent @click="emit('close', item)">
        <component :is="item.icon" class="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
        <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
        <span class="text-xs">{{ item.category }}</span>
        <CornerDownLeft aria-hidden="true" class="h-4 w-4" :class="{ 'invisible': position !== active }" />
      </li>
    </ul>
    <p v-if="!matches.length" class="mx-empty" role="status">Совпадений нет. Попробуйте другое название.</p>
    <footer class="flex flex-wrap gap-4 border-t border-matrix-border pt-3 text-xs text-matrix-muted">
      <span><kbd>↑</kbd> <kbd>↓</kbd> Выбрать</span>
      <span><kbd>Enter</kbd> Открыть</span>
      <span class="ml-auto"><kbd>Esc</kbd> Закрыть</span>
    </footer>
  </AppDialog>
</template>

<style scoped>
.quick-navigation {
  width: min(510px, 94vw);
  max-width: none;
  max-height: 94vh;
  margin: clamp(3vh, 50vh - 264px, 18vh) auto auto;
  padding: 18px;
}
.quick-navigation :deep(header) { margin-bottom: 12px; }
.command-list { max-height: min(320px, 94vh - 210px); overflow-y: auto; margin: 10px 0; }
.command-list li {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 8px 12px;
  border-radius: var(--mx-radius-control);
  font-size: 14px;
  cursor: pointer;
}
.command-list li:not([aria-selected="true"]) :is(svg, .text-xs) { color: var(--mx-muted); }
.command-list li[aria-selected="true"] { color: var(--mx-accent); background: rgb(var(--mx-accent-rgb) / .1); }
</style>
