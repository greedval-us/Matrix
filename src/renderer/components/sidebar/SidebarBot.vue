<script setup lang="ts">
import { StickyNote, ListTodo } from 'lucide-vue-next';
import { useModalsStore } from '../../stores/modals';
defineProps({ collapsed: Boolean });
const modalsStore = useModalsStore();
</script>

<template>
  <div class="quick-actions px-2 py-2">
    <button
      class="quick-action"
      :class="{ 'is-collapsed': collapsed }"
      aria-label="Добавить заметку"
      title="Добавить заметку"
      @click="modalsStore.openNoteModal()"
    >
      <StickyNote aria-hidden="true" class="h-[18px] w-[18px] shrink-0" />
      <span class="action-label">Добавить заметку</span>
    </button>
    <button
      class="quick-action"
      :class="{ 'is-collapsed': collapsed }"
      aria-label="Добавить задачу"
      title="Добавить задачу"
      @click="modalsStore.openTaskModal()"
    >
      <ListTodo aria-hidden="true" class="h-[18px] w-[18px] shrink-0" />
      <span class="action-label">Добавить задачу</span>
    </button>
  </div>
</template>

<style scoped>
.quick-action {
  display: flex;
  width: 100%;
  min-height: var(--sidebar-row-height, 40px);
  align-items: center;
  gap: 11px;
  padding: var(--sidebar-row-padding, 9px) 14px;
  border-radius: 10px;
  color: rgb(var(--mx-muted-rgb));
  font-size: 12px;
  white-space: nowrap;
  text-align: left;
  overflow: hidden;
  transition:
    background var(--mx-motion-fast),
    color var(--mx-motion-fast);
}
.quick-action:hover {
  background: rgb(var(--mx-raised-rgb) / 0.8);
  color: rgb(var(--mx-strong-rgb));
}
.action-label { transition: opacity var(--mx-motion-fast); }
.is-collapsed .action-label { opacity: 0; }
</style>
