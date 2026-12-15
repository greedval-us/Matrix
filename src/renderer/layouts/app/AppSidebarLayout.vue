<script setup lang="ts">
import { useTemplateRef } from 'vue';
import Sidebar from '../../components/AppSidebar.vue';
import NoteModal from '../../components/modal/NoteModal.vue';
import TaskModal from '../../components/modal/TaskModal.vue';
import { finishDialogLeave } from '../../components/ui/AppDialog.vue';
import { useModalsStore } from '../../stores/modals';

const mainContent = useTemplateRef<HTMLElement>('mainContent');
const modalsStore = useModalsStore();
</script>

<template>
  <div class="app-shell flex h-full min-h-0 w-full">
    <a href="#main-content" class="mx-skip-link" @click.prevent="mainContent?.focus()">
      Перейти к содержимому
    </a>
    <Sidebar />
    <main
      ref="mainContent"
      id="main-content"
      tabindex="-1"
      class="min-h-0 min-w-0 flex-1 overflow-auto"
    >
      <router-view v-slot="{ Component, route: currentRoute }">
        <Transition name="page" mode="out-in" @before-enter="mainContent && (mainContent.scrollTop = 0)">
          <component :is="Component" :key="currentRoute.path" />
        </Transition>
      </router-view>
    </main>
    <Transition name="dialog" @after-leave="finishDialogLeave">
      <NoteModal v-if="modalsStore.noteModalOpen" />
    </Transition>
    <Transition name="dialog" @after-leave="finishDialogLeave">
      <TaskModal v-if="modalsStore.taskModalOpen" />
    </Transition>
  </div>
</template>

<style scoped>
.app-shell {
  background: var(--mx-background);
}
</style>
