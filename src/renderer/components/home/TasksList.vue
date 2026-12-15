<script setup lang="ts">
import { computed } from 'vue';
import { Trash2, Check, Plus } from 'lucide-vue-next';
import { useTasksStore } from '../../stores/tasksStore';
import { useModalsStore } from '../../stores/modals';
const tasksStore = useTasksStore();
const modals = useModalsStore();
const activeTasks = computed(() => tasksStore.state.tasks.filter(task => !task.done).length);
</script>

<template>
  <section>
    <div class="mb-3 flex min-h-9 items-center justify-between gap-2">
      <h2 class="flex flex-wrap items-baseline gap-x-2 text-base font-semibold text-matrix-strong">
        Задачи
        <span v-if="tasksStore.state.tasks.length" class="text-sm font-normal tabular-nums text-matrix-muted">
          {{ activeTasks ? `${activeTasks} в работе` : 'Все выполнены' }}
        </span>
      </h2>
      <button
        class="flex min-h-9 items-center gap-1 rounded-lg px-2 text-sm text-matrix-secondary transition-colors hover:bg-matrix-raised hover:text-matrix-strong"
        aria-label="Добавить задачу"
        @click="modals.openTaskModal()"
      >
        <Plus aria-hidden="true" class="h-4 w-4" />Добавить
      </button>
    </div>
    <p v-if="!tasksStore.state.tasks.length" class="pb-2 text-sm text-matrix-muted">
      Пока нет задач.
    </p>
    <ul v-else class="divide-y divide-matrix-border">
      <li v-for="task in tasksStore.state.tasks" :key="task.id" class="flex items-start gap-3 py-3">
        <button
          class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-matrix-control transition-colors"
          :class="task.done ? '!border-matrix-accent bg-matrix-accent text-matrix-on-accent' : ''"
          :aria-label="task.done ? 'Возобновить задачу' : 'Завершить задачу'"
          :aria-pressed="task.done"
          @click="tasksStore.toggleTaskDone(task.id)"
        >
          <Check aria-hidden="true" v-if="task.done" class="h-3 w-3" />
        </button>
        <div class="min-w-0 flex-1">
          <h3
            :class="[
              'break-words text-sm font-medium',
              task.done ? 'text-matrix-muted line-through' : 'text-matrix-text',
            ]"
          >
            {{ task.title }}
          </h3>
          <p v-if="task.text" class="mt-1 break-words text-sm leading-5 text-matrix-muted">{{ task.text }}</p>
          <p class="mt-2 text-xs text-matrix-muted">
            {{ new Date(task.createdAt).toLocaleString('ru-RU') }}
          </p>
        </div>
        <button
          class="mx-icon-button mx-icon-button-compact"
          title="Удалить задачу"
          aria-label="Удалить задачу"
          @click="tasksStore.deleteTask(task.id)"
        >
          <Trash2 aria-hidden="true" class="h-3.5 w-3.5" />
        </button>
      </li>
    </ul>
  </section>
</template>
