<script setup lang="ts">
import { Plus } from 'lucide-vue-next';
import { ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useTabStore } from '../stores/tabStore';
import { useSearchUIStore } from '../stores/uistore/serchStoreUI';
import TabHeader from '../components/panel/TabHeaderPanel.vue';
import SearchTabPanel from '../components/panel/SearchTabPanel.vue';

const tabStore = useTabStore();
const searchUI = useSearchUIStore();
const route = useRoute();
const tabsContainer = ref<HTMLElement | null>(null);
if (!tabStore.state.tabs.length) tabStore.addTab();

watch([tabsContainer, () => tabStore.state.activeTabId], ([container]) => {
  container?.querySelector('[aria-current="page"]')?.closest('.search-tab')
    ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}, { flush: 'post' });
watch(
  () => [route.query.key, route.query.value],
  ([key, value]) => {
    const field = searchUI.icons.find(item => item.type === key);
    if (field && typeof value === 'string') {
      const id = tabStore.addTab();
      searchUI.quickSearch(id, { [field.type]: { key: field.type, value } });
    }
  },
  { immediate: true },
);
</script>

<template>
  <div class="flex h-full min-h-0 min-w-0 flex-col">
    <div class="search-tabs-toolbar flex shrink-0 items-center gap-2 border-b border-matrix-border px-3 py-1 md:px-5">
      <nav
        ref="tabsContainer"
        class="search-tabs-list flex min-w-0 flex-1 gap-1.5 overflow-x-auto"
        aria-label="Вкладки поиска"
      >
        <TabHeader v-for="tab in tabStore.state.tabs" :key="tab.id" :tab="tab" />
      </nav>
      <button
        class="mx-button search-new-tab shrink-0 !px-3 !py-2 text-xs"
        aria-label="Новая вкладка"
        title="Новая вкладка"
        @click="tabStore.addTab()"
      >
        <Plus aria-hidden="true" class="h-4 w-4" /><span class="hidden sm:inline">Новая вкладка</span>
      </button>
    </div>
    <SearchTabPanel />
  </div>
</template>

<style scoped>
.search-tabs-toolbar {
  background: rgb(var(--mx-rail-rgb) / 0.62);
  backdrop-filter: blur(20px);
}
.search-tabs-list { padding: 6px; scrollbar-width: thin; }
@media (prefers-reduced-motion: no-preference) {
  .search-tabs-list { scroll-behavior: smooth; }
}
.search-new-tab { min-height: 36px; }
</style>
