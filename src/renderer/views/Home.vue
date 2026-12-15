<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { Search } from 'lucide-vue-next';
import { useNotesStore } from '../stores/notesStore';
import { useTasksStore } from '../stores/tasksStore';
import { useHistoryStore } from '../stores/historyStore';
import NotesList from '../components/home/NotesList.vue';
import TasksList from '../components/home/TasksList.vue';
import SearchHistoryList from '../components/home/SearchHistoryList.vue';
import PageHeading from '../components/ui/PageHeading.vue';
const notesStore = useNotesStore();
const tasksStore = useTasksStore();
const historyStore = useHistoryStore();
const error = ref('');
const loading = ref(true);
onMounted(async () => {
  const results = await Promise.allSettled([
    notesStore.loadNotes(),
    tasksStore.loadTasks(),
    historyStore.loadHistory(),
  ]);
  if (results.some((result) => result.status === 'rejected')) {
    error.value = 'Часть данных не загрузилась. Откройте главную ещё раз.';
  }
  loading.value = false;
});
</script>

<template>
  <div class="mx-page mx-auto max-w-[1320px]">
    <PageHeading title="Рабочее пространство" class="!items-center">
      <div class="flex flex-wrap items-center gap-2">
        <router-link to="/search" class="mx-button mx-button-primary">
          <Search aria-hidden="true" class="h-4 w-4" />Открыть поиск
        </router-link>
        <router-link to="/package-search" class="mx-button">Поиск по списку</router-link>
      </div>
    </PageHeading>
    <div v-if="error" role="alert" class="mx-alert mb-5">{{ error }}</div>
    <p v-if="loading" role="status" class="py-6 text-sm text-matrix-muted">Загружаем рабочее пространство…</p>
    <div v-else class="home-sections space-y-5">
      <SearchHistoryList class="mx-panel p-5 md:p-6" />
      <div class="home-organizer mx-panel">
        <NotesList class="min-w-0 p-5 md:p-6" />
        <TasksList class="min-w-0 p-5 md:p-6" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.home-sections {
  container-type: inline-size;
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
