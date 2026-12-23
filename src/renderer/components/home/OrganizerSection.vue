<script setup lang="ts">
import { Plus, type LucideIcon } from 'lucide-vue-next';
import IconButton from '../ui/IconButton.vue';
import SectionTitle from '../ui/SectionTitle.vue';

defineProps<{ title: string; icon: LucideIcon; count: number; action: string; hint: string }>();
defineEmits<{ add: [] }>();
</script>

<template>
  <section>
    <div class="mb-3 flex items-center justify-between gap-2">
      <SectionTitle :title="title" :icon="icon" :count="count" />
      <IconButton :icon="Plus" :label="action" class="add-action" @click="$emit('add')" />
    </div>
    <slot v-if="count" />
    <button v-else type="button" class="empty-action" @click="$emit('add')">{{ hint }}</button>
  </section>
</template>

<style scoped>
.add-action { color: var(--mx-accent); background: rgb(var(--mx-accent-rgb) / .09); }
.add-action:hover:not(:disabled) { color: var(--mx-accent); background: rgb(var(--mx-accent-rgb) / .16); }
.empty-action {
  width: 100%;
  text-align: left;
  padding: 14px;
  font-size: 14px;
  border: 1px dashed var(--mx-border);
  border-radius: var(--mx-radius-control);
  color: var(--mx-muted);
  transition: background var(--mx-motion-fast), color var(--mx-motion-fast), border-color var(--mx-motion-fast);
}
.empty-action:hover { border-color: var(--mx-accent); background: rgb(var(--mx-accent-rgb) / .04); color: var(--mx-accent); }
</style>
