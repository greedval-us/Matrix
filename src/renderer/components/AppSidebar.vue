<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from 'vue';
import { useRoute } from 'vue-router';
import { Moon, PanelLeftClose, PanelLeftOpen, Sun, Search } from 'lucide-vue-next';
import matrixLogo from '../../public/matrix.png';
import { APP_DISPLAY_NAME } from '../../shared/constants/appDisplayName.ts';
import IndexIndicator from './sidebar/IndexIndicator.vue';
import IconButton from './ui/IconButton.vue';
import SidebarNav from './sidebar/SidebarNav.vue';
import SidebarBot from './sidebar/SidebarBot.vue';
import AppUpdateIndicator from './updates/AppUpdateIndicator.vue';
import { useAppearance } from '../composables/useAppearance.ts';

defineEmits<{ navigate: [] }>();
const route = useRoute();
const { isDark, toggleAppearance } = useAppearance();
const compactWindow = globalThis.matchMedia?.('(max-width: 959px)');
const isCompact = shallowRef(compactWindow?.matches ?? false);
const wideCollapsed = shallowRef(false);
const compactCollapsed = shallowRef(true);
const isCollapsed = computed(() => isCompact.value ? compactCollapsed.value : wideCollapsed.value);

const toggleLabel = computed(() => isCollapsed.value ? 'Развернуть меню' : 'Свернуть меню');
const themeLabel = computed(() => isDark.value ? 'Включить светлую тему' : 'Включить тёмную тему');

function toggleSidebar() {
  fitSidebar();
  const preference = isCompact.value ? compactCollapsed : wideCollapsed;
  preference.value = !preference.value;
}
function fitSidebar() {
  isCompact.value = compactWindow?.matches ?? false;
}
onMounted(() => compactWindow?.addEventListener('change', fitSidebar));
onUnmounted(() => compactWindow?.removeEventListener('change', fitSidebar));
</script>

<template>
  <aside
    class="app-sidebar flex h-full shrink-0 flex-col"
    :class="{ 'is-collapsed': isCollapsed }"
    aria-label="Боковая панель"
  >
    <header class="sidebar-header">
      <IconButton class="sidebar-toggle" :icon="isCollapsed ? PanelLeftOpen : PanelLeftClose"
        :label="toggleLabel" :aria-expanded="!isCollapsed" aria-controls="sidebar-navigation" @click="toggleSidebar" />
      <router-link to="/" class="sidebar-brand" :aria-label="`${APP_DISPLAY_NAME} — главная`"
        :inert="isCollapsed">
        <img :src="matrixLogo" alt="" width="24" height="24" class="h-6 w-6 rounded-md" />
        {{ APP_DISPLAY_NAME }}
      </router-link>
    </header>
    <button type="button" class="quick-trigger" aria-label="Быстрый переход" title="Быстрый переход (Ctrl+K)"
      aria-haspopup="dialog" aria-keyshortcuts="Control+k Meta+k" @click="$emit('navigate')">
      <Search aria-hidden="true" class="h-4 w-4" />
      <template v-if="!isCollapsed">Перейти <kbd class="ml-auto">Ctrl K</kbd></template>
    </button>
    <div id="sidebar-navigation" class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-2">
      <SidebarNav :collapsed="isCollapsed" />
    </div>
    <SidebarBot v-if="route.name !== 'Home'" :collapsed="isCollapsed" />
    <div class="sidebar-footer">
      <IndexIndicator :collapsed="isCollapsed" />
      <AppUpdateIndicator />
      <IconButton :label="themeLabel" :icon="isDark ? Sun : Moon" @click="toggleAppearance" />
    </div>
  </aside>
</template>

<style scoped>
.app-sidebar {
  --sidebar-row-height: var(--mx-nav-height);
  --sidebar-row-padding: var(--mx-nav-padding);
  width: 222px;
  background: rgb(var(--mx-rail-rgb));
  border-right: 1px solid rgb(var(--mx-border-rgb) / .8);
  transition: width var(--mx-motion-standard) var(--mx-ease);
  overflow: hidden;
}
.app-sidebar.is-collapsed { width: 57px; }
.sidebar-header {
  display: flex;
  align-items: center;
  flex: none;
  height: 54px;
  padding: 0 10px;
  gap: 10px;
}
.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  color: rgb(var(--mx-strong-rgb));
  font-size: 18px;
  font-weight: 680;
  letter-spacing: -.035em;
  transition: opacity var(--mx-motion-fast);
}
.is-collapsed .sidebar-brand { opacity: 0; }
.quick-trigger {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  padding: 0 10px;
  height: var(--sidebar-row-height);
  margin: 0 8px 2px;
  border-radius: var(--mx-radius-control);
  background: rgb(var(--mx-input-rgb) / .8);
  border: 1px solid var(--mx-border);
  color: var(--mx-muted);
  font-size: 14px;
  white-space: nowrap;
  transition: border-color var(--mx-motion-fast), color var(--mx-motion-fast);
}
.quick-trigger:hover { color: var(--mx-accent); border-color: rgb(var(--mx-accent-rgb) / .45); }
.is-collapsed .quick-trigger { justify-content: center; }
.sidebar-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  margin: 0 8px;
  padding: 10px 0;
  border-top: 1px solid var(--mx-border);
}
.is-collapsed .sidebar-footer { flex-direction: column; }
@media (max-height: 620px) {
  .app-sidebar { --sidebar-row-height: 31px; --sidebar-row-padding: 4px; }
  .sidebar-header { height: 42px; }
  #sidebar-navigation { padding-block: 4px; }
  .sidebar-footer { padding-block: 4px; }
}
</style>
