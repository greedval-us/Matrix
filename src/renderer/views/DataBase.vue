<script setup lang="ts">
import { watch } from 'vue';
import { RefreshCw } from 'lucide-vue-next';
import { useDatabaseStore } from '../stores/uistore/databaseStoreUI';
import { ALL_SOURCE_TYPES } from '../utils/catalog.js';
import PageHeading from '../components/ui/PageHeading.vue';
import CatalogFilters from '../components/catalog/CatalogFilters.vue';
import CatalogTable from '../components/catalog/CatalogTable.vue';
import CatalogPagination from '../components/catalog/CatalogPagination.vue';
const dbStore = useDatabaseStore();
watch(() => dbStore.connectionRevision, () => {
  if (!dbStore.state.rows.length && !dbStore.state.loading) dbStore.fetchAll();
}, { immediate: true });
</script>

<template>
  <div class="mx-page mx-auto flex h-full min-h-0 max-w-[1500px] flex-col">
    <PageHeading title="Каталог источников">
      <button class="mx-button" :disabled="dbStore.state.loading" @click="dbStore.fetchAll()">
        <RefreshCw
          aria-hidden="true"
          class="h-4 w-4"
          :class="{ 'animate-spin': dbStore.state.loading }"
        />Обновить
      </button>
    </PageHeading>
    <p v-if="dbStore.state.error" role="alert" class="mx-alert mb-5">{{ dbStore.state.error }}</p>
    <div class="mx-panel flex min-h-0 flex-col overflow-hidden">
      <CatalogFilters :types="dbStore.types" :selected-type="dbStore.state.selectedType"
        :row-count="dbStore.filteredRowCount" :record-count="dbStore.filteredCountSum"
        :show-totals="dbStore.state.rows.length > 0 || (!dbStore.state.loading && !dbStore.state.error)"
        @filter="dbStore.setFilter" />
      <CatalogTable :rows="dbStore.pagedRows" :loading="dbStore.state.loading" :error="dbStore.state.error"
        :filtered="dbStore.state.selectedType !== ALL_SOURCE_TYPES" :sort-key="dbStore.state.sortKey"
        :sort-direction="dbStore.state.sortDirection" @sort="dbStore.setSort" />
      <CatalogPagination v-if="dbStore.pageCount > 1" :page="dbStore.state.page" :page-count="dbStore.pageCount"
        :total="dbStore.filteredRowCount" :loading="dbStore.state.loading" @page="dbStore.setPage" />
    </div>
  </div>
</template>
