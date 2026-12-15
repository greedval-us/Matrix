<script setup lang="ts">
import { useTabStore } from '../../stores/tabStore';
import SearchTabContent from '../search/SearchTabContent.vue';
const tabStore = useTabStore();
</script>

<template>
  <div class="min-h-0 min-w-0 flex-1">
    <SearchTabContent
      v-if="tabStore.state.activeTabId"
      :key="tabStore.state.activeTabId"
      :tab-id="tabStore.state.activeTabId"
      class="search-tab-content"
    />
  </div>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .search-tab-content { animation: reveal-tab var(--mx-motion-standard) var(--mx-ease); }
  @keyframes reveal-tab { from { opacity: .65; } to { opacity: 1; } }
}
</style>
