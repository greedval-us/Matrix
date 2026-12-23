<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { usePackagesSearchStoreUI } from '../stores/uistore/packejesSearchStoreUI.ts';
import PageHeading from '../components/ui/PageHeading.vue';
import PackageSearchForm from '../components/packages/PackageSearchForm.vue';
import PackageSearchLog from '../components/packages/PackageSearchLog.vue';
const store = usePackagesSearchStoreUI();
const { queryText, searchField, formats, logs, isRunning, stopping, progress, mode } = storeToRefs(store);
</script>

<template>
  <div class="mx-page mx-auto max-w-[1200px]">
    <PageHeading title="Пакетный поиск" />
    <div class="batch-layout">
      <PackageSearchForm
        v-model:mode="mode"
        v-model:query-text="queryText" v-model:search-field="searchField" v-model:formats="formats"
        :is-running="isRunning" :stopping="stopping" @search="store.runSearch" @open-file="store.openFile" @cancel="store.cancelSearch"
      />
      <PackageSearchLog v-if="isRunning || logs.length" :logs="logs" :progress="progress" :is-running="isRunning" />
    </div>
  </div>
</template>

<style scoped>
.mx-page { container-type: inline-size; }
.batch-layout { display: grid; align-items: start; gap: var(--mx-page-gap); }
@container (min-width: 870px) {
  .batch-layout:has(> section) { grid-template-columns: minmax(0, 1.55fr) minmax(310px, 1fr); }
}
</style>
