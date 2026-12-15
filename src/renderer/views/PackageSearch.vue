<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { usePackagesSearchStoreUI } from '../stores/uistore/packejesSearchStoreUI.ts';
import PageHeading from '../components/ui/PageHeading.vue';
import PackageSearchForm from '../components/packages/PackageSearchForm.vue';
import PackageSearchLog from '../components/packages/PackageSearchLog.vue';
const store = usePackagesSearchStoreUI();
const { queryText, searchField, formats, logs, isRunning, mode } = storeToRefs(store);
</script>

<template>
  <div class="mx-page mx-auto max-w-[1200px]">
    <PageHeading title="Пакетный поиск" />
    <div class="grid items-start gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
      <PackageSearchForm
        v-model:mode="mode"
        v-model:query-text="queryText" v-model:search-field="searchField" v-model:formats="formats"
        :is-running="isRunning" @search="store.runSearch" @open-file="store.openFile" @cancel="store.cancelSearch"
      />
      <PackageSearchLog v-if="isRunning || logs.length" :logs="logs" :is-running="isRunning" />
    </div>
  </div>
</template>
