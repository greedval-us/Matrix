<script setup lang="ts">
import { nextTick, useTemplateRef } from 'vue';
import { controlValue } from '../../formEvents.ts';
import { X, LoaderCircle, Search } from 'lucide-vue-next';
import { useTabStore, type Tab } from '../../stores/tabStore';
import { useSearchUIStore } from '../../stores/uistore/serchStoreUI';
const props = defineProps<{ tab: Tab }>();
const editor = useTemplateRef('editor');
const label = useTemplateRef('label');
const tabStore = useTabStore();
const searchUI = useSearchUIStore();

async function rename() {
  tabStore.startEdit(props.tab);
  await nextTick();
  editor.value?.select();
}

async function endEdit(cancel = false) {
  if (tabStore.state.editingTabId !== props.tab.id) return;
  if (cancel) tabStore.updateEditTitle('');
  tabStore.finishEdit(props.tab);
  await nextTick();
  label.value?.focus();
}
</script>

<template>
  <div
    :class="[
      'search-tab flex shrink-0 items-center gap-1 rounded-xl border px-2 py-1',
      tab.id === tabStore.state.activeTabId
        ? 'search-tab-active text-matrix-strong'
        : 'border-transparent text-matrix-muted hover:bg-matrix-panel/70',
    ]"
  >
    <input ref="editor"
      v-if="tabStore.state.editingTabId === tab.id"
      :value="tabStore.state.editTitle"
      class="mx-input !w-36 !min-h-8 !py-1 text-xs"
      aria-label="Название вкладки"
      @input="tabStore.updateEditTitle(controlValue($event))"
      @keydown.enter.prevent="endEdit()"
      @keydown.esc.prevent="endEdit(true)"
      @blur="tabStore.state.editingTabId === tab.id && tabStore.finishEdit(tab)"
      autofocus
    />
    <button
      v-else
      ref="label"
      type="button"
      class="flex max-w-[200px] items-center gap-2 px-2 py-1.5 text-[13px] font-medium"
      v-bind="tab.id === tabStore.state.activeTabId ? { 'aria-current': 'page' } : {}"
      :title="tab.title + ' · Двойной щелчок или F2 для переименования'"
      @click="tabStore.setActive(tab.id)"
      @dblclick="rename" @keydown.f2.prevent="rename"
    >
      <LoaderCircle
        aria-hidden="true"
        v-if="searchUI.getLoading(tab.id)"
        class="h-3 w-3 shrink-0 animate-spin text-matrix-accent"
      />
      <Search v-else aria-hidden="true" class="h-3.5 w-3.5 shrink-0" :class="{ 'text-matrix-accent': tab.id === tabStore.state.activeTabId }" />
      <span class="truncate">{{ tab.title }}</span>
    </button>
    <button
      v-if="tabStore.state.tabs.length > 1"
      type="button"
      class="mx-icon-button mx-icon-button-compact search-tab-close"
      :aria-label="'Закрыть вкладку ' + tab.title"
      title="Закрыть вкладку"
      @click="tabStore.closeTab(tab.id)"
    >
      <X aria-hidden="true" class="h-3 w-3" />
    </button>
  </div>
</template>

<style scoped>
.search-tab {
  min-height: 38px;
  transition: color var(--mx-motion-fast), background var(--mx-motion-standard),
    border-color var(--mx-motion-standard), box-shadow var(--mx-motion-standard);
}
.search-tab-active {
  background: rgb(var(--mx-panel-rgb));
  border-color: rgb(var(--mx-border-rgb) / 0.8);
  box-shadow: 0 2px 5px rgb(0 0 0 / 0.04), 0 1px 2px rgb(0 0 0 / 0.03);
}
.search-tab-close { width: 24px; height: 24px; border-radius: 7px; }
</style>
