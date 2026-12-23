<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import { ListTodo, Check, Eye, EyeOff } from 'lucide-vue-next';
import OrganizerSection from './OrganizerSection.vue';
import DeleteAction from '../ui/DeleteAction.vue';
import ItemTime from './ItemTime.vue';
import { useTasksStore } from '../../stores/tasksStore';
import { useModalsStore } from '../../stores/modals';
const tasksStore = useTasksStore();
const modals = useModalsStore();
const hideDone = shallowRef(false);
const tasks = computed(() => tasksStore.state.tasks);
const pending = computed(() => tasks.value.filter(task => !task.done));
const completed = computed(() => tasks.value.length - pending.value.length);
</script>

<template>
  <OrganizerSection title="Задачи" :icon="ListTodo" :count="tasksStore.state.tasks.length"
    action="Добавить задачу" hint="Запланировать следующую задачу" @add="modals.openTaskModal()">
    <div class="mb-1 flex items-center gap-3">
      <span role="status" class="text-xs tabular-nums text-matrix-muted">Выполнено {{ completed }} из {{ tasks.length }}</span>
      <div aria-hidden="true" class="h-1.5 flex-1 overflow-hidden rounded-full bg-matrix-raised">
        <div class="h-full rounded-full bg-matrix-accent transition-[width]" :style="{ width: completed / tasks.length * 100 + '%' }" />
      </div>
      <button v-if="completed || hideDone" type="button" class="mx-text-action" @click="hideDone = !hideDone">
        <component :is="hideDone ? Eye : EyeOff" aria-hidden="true" class="h-4 w-4" />
        {{ hideDone ? 'Показать все' : 'Скрыть готовые' }}
      </button>
    </div>
    <p v-if="hideDone && !pending.length" role="status" class="py-3 text-sm text-matrix-secondary">Все задачи выполнены</p>
    <ul v-else class="divide-y divide-matrix-border">
      <li v-for="task in (hideDone ? pending : tasks)" :key="task.id" class="flex items-start gap-3 py-3">
        <button
          class="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-matrix-control transition-colors hover:border-matrix-accent"
          :class="task.done ? '!border-matrix-accent bg-matrix-accent text-matrix-on-accent' : ''"
          :aria-label="task.done ? 'Возобновить задачу' : 'Завершить задачу'"
          :aria-pressed="task.done"
          @click="tasksStore.toggleTaskDone(task.id)"
        >
          <Check aria-hidden="true" v-if="task.done" class="h-4 w-4" />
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
          <p v-if="task.text" class="mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-matrix-muted">{{ task.text }}</p>
          <ItemTime class="mt-2" :date="task.createdAt" />
        </div>
        <DeleteAction label="Удалить задачу" :remove="() => tasksStore.deleteTask(task.id)" />
      </li>
    </ul>
  </OrganizerSection>
</template>
