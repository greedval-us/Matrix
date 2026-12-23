<script setup lang="ts">
import type { LucideIcon } from 'lucide-vue-next';
defineProps<{ to: string; icon: LucideIcon; label: string; collapsed?: boolean; count?: number }>();
</script>

<template>
  <router-link
    :to="to"
    :title="count ? label + ' · Открыто вкладок: ' + count : label"
    :aria-label="label"
    class="sidebar-item"
    :class="{ 'is-collapsed': collapsed }"
    exact-active-class="sidebar-item-active"
  >
    <component :is="icon" aria-hidden="true" class="h-[18px] w-[18px] shrink-0" />
    <span class="item-label">{{ label }}</span>
    <span v-if="count && !collapsed" class="ml-auto rounded-md bg-matrix-panel/75 px-1.5 text-xs tabular-nums" aria-hidden="true">{{ count }}</span>
  </router-link>
</template>

<style scoped>
.sidebar-item {
  display: flex;
  align-items: center;
  gap: 11px;
  min-height: var(--sidebar-row-height);
  border-radius: 9px;
  padding: var(--sidebar-row-padding) 11px;
  color: rgb(var(--mx-secondary-rgb));
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  outline-offset: -3px;
  transition:
    color var(--mx-motion-fast),
    background var(--mx-motion-fast);
}
.sidebar-item:hover {
  color: rgb(var(--mx-strong-rgb));
  background: rgb(var(--mx-raised-rgb) / 0.8);
}
.sidebar-item-active {
  color: var(--mx-accent);
  background: rgb(var(--mx-accent-rgb) / 0.11);
  font-weight: 600;
}
.sidebar-item-active:not(.is-collapsed) { box-shadow: inset 3px 0 var(--mx-accent); }
.sidebar-item svg { transition: transform var(--mx-motion-fast), color var(--mx-motion-fast); }
.sidebar-item:hover svg { color: var(--mx-accent); }
@media (prefers-reduced-motion: no-preference) {
  .sidebar-item:hover svg { transform: scale(1.08); }
}
.sidebar-item-active:hover {
  color: var(--mx-accent);
  background: rgb(var(--mx-accent-rgb) / 0.15);
}
.item-label {
  display: block;
  min-width: 0;
  overflow: hidden;
  transition: opacity var(--mx-motion-fast);
}
.is-collapsed .item-label { opacity: 0; }
</style>
