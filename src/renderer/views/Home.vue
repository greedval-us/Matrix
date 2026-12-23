<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { SearchField } from '../../shared/ipc/search';
import { useTabStore } from '../stores/tabStore';
import { useSearchUIStore } from '../stores/uistore/serchStoreUI';
import { PackageSearch, RefreshCw } from 'lucide-vue-next';
import { useNotesStore } from '../stores/notesStore';
import { useTasksStore } from '../stores/tasksStore';
import { useHistoryStore } from '../stores/historyStore';
import QuickSearch from '../components/home/QuickSearch.vue';
import NotesList from '../components/home/NotesList.vue';
import TasksList from '../components/home/TasksList.vue';
import SearchHistoryList from '../components/home/SearchHistoryList.vue';
import PageHeading from '../components/ui/PageHeading.vue';
const tabs = useTabStore();
const search = useSearchUIStore();
const router = useRouter();
const notesStore = useNotesStore();
const tasksStore = useTasksStore();
const historyStore = useHistoryStore();
const error = ref('');
const loading = ref(true);
onMounted(loadWorkspace);

function openSearch(key: SearchField, value: string, run = true) {
  const id = tabs.addTab();
  if (run) {
    search.quickSearch(id, { [key]: { key, value } });
  } else {
    search.toggleField(id, key);
    search.setFieldValue(id, key, value);
  }
  router.push({ name: 'Search' });
}

async function loadWorkspace() {
  loading.value = true;
  error.value = '';
  const results = await Promise.allSettled([
    notesStore.loadNotes(),
    tasksStore.loadTasks(),
    historyStore.loadHistory(),
  ]);
  if (results.some((result) => result.status === 'rejected')) {
    error.value = 'Не удалось загрузить часть данных.';
  }
  loading.value = false;
}
</script>

<template>
  <div class="mx-page mx-auto max-w-[1320px]">
    <PageHeading title="Рабочее пространство">
      <router-link to="/package-search" class="mx-button">
        <PackageSearch aria-hidden="true" class="h-4 w-4" />Пакетный поиск
      </router-link>
    </PageHeading>
    <QuickSearch @open="openSearch" class="mx-panel-body mb-[var(--mx-page-gap)]" />
    <div v-if="error" role="alert" class="mx-alert mb-5 flex items-center justify-between gap-3">
      {{ error }}
      <button type="button" class="mx-button" @click="loadWorkspace">
        <RefreshCw class="h-4 w-4" aria-hidden="true" />Повторить
      </button>
    </div>
    <p v-if="loading" role="status" class="py-6 text-sm text-matrix-muted">Загружаем рабочее пространство…</p>
    <div v-else class="home-sections">
      <SearchHistoryList @repeat="openSearch" class="mx-panel mx-panel-body" />
      <div class="home-organizer mx-panel">
        <NotesList class="mx-panel-body min-w-0" />
        <TasksList class="mx-panel-body min-w-0" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.home-sections {
  container-type: inline-size;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--mx-page-gap);
}
.home-organizer {
  display: grid;
}
.home-organizer > :last-child {
  border-top: 1px solid var(--mx-border);
}
@container (min-width: 640px) {
  .home-organizer {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .home-organizer > :last-child {
    border-top: 0;
    border-left: 1px solid var(--mx-border);
  }
}
</style>
