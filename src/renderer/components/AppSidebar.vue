<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from 'vue';
import { useRoute } from 'vue-router';
import { Moon, PanelLeftClose, PanelLeftOpen, Sun } from 'lucide-vue-next';
import matrixLogo from '../../public/matrix.png';
import { APP_DISPLAY_NAME } from '../../shared/constants/appDisplayName.ts';
import SidebarNav from './sidebar/SidebarNav.vue';
import SidebarBot from './sidebar/SidebarBot.vue';
import AppUpdateIndicator from './updates/AppUpdateIndicator.vue';
import { useAppearance } from '../composables/useAppearance.ts';

const route = useRoute();
const { isDark, toggleAppearance } = useAppearance();
const compactWindow = globalThis.matchMedia?.('(max-width: 959px)');
const isCompact = shallowRef(compactWindow?.matches ?? false);
const wideCollapsed = shallowRef(false);
const compactCollapsed = shallowRef(true);
const isCollapsed = computed(() => isCompact.value ? compactCollapsed.value : wideCollapsed.value);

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
    <router-link
      to="/"
      class="sidebar-brand flex shrink-0 items-center gap-3"
      :aria-label="`${APP_DISPLAY_NAME} — главная`"
    >
      <img
        :src="matrixLogo"
        alt=""
        width="32"
        height="32"
        class="brand-mark h-8 w-8 shrink-0 object-contain"
      />
      <span class="brand-name sidebar-label">{{ APP_DISPLAY_NAME }}</span>
    </router-link>
    <div id="sidebar-navigation" class="min-h-0 flex-1 overflow-y-auto overflow-x-hidden py-2">
      <SidebarNav :collapsed="isCollapsed" />
    </div>
    <SidebarBot v-if="route.name !== 'Home'" :collapsed="isCollapsed" />
    <div class="sidebar-footer">
      <button
        class="mx-icon-button"
        :aria-label="isDark ? 'Включить светлую тему' : 'Включить тёмную тему'"
        :title="isDark ? 'Включить светлую тему' : 'Включить тёмную тему'"
        @click="toggleAppearance"
      >
        <component :is="isDark ? Sun : Moon" aria-hidden="true" class="h-[18px] w-[18px]" />
      </button>
      <AppUpdateIndicator />
      <button
        class="mx-icon-button sidebar-toggle"
        :aria-label="isCollapsed ? 'Развернуть меню' : 'Свернуть меню'"
        :title="isCollapsed ? 'Развернуть меню' : 'Свернуть меню'"
        :aria-expanded="!isCollapsed"
        aria-controls="sidebar-navigation"
        @click="toggleSidebar"
      >
        <component
          :is="isCollapsed ? PanelLeftOpen : PanelLeftClose"
          aria-hidden="true"
          class="h-4 w-4"
        />
      </button>
    </div>
  </aside>
</template>

<style scoped>
.app-sidebar {
  width: 216px;
  background: rgb(var(--mx-rail-rgb));
  border-right: 1px solid rgb(var(--mx-border-rgb) / 0.8);
  transition: width var(--mx-motion-standard) var(--mx-ease);
  overflow: hidden;
}
.app-sidebar.is-collapsed {
  width: 64px;
}
.sidebar-brand {
  height: 76px;
  padding: 0 16px;
  white-space: nowrap;
}
.brand-mark {
  display: block;
  border-radius: 8px;
}
.brand-name {
  color: rgb(var(--mx-strong-rgb));
  font-size: 20px;
  line-height: 1;
  font-weight: 650;
  letter-spacing: -0.04em;
}
.sidebar-label {
  display: block;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  transition: opacity var(--mx-motion-fast);
}
.is-collapsed .sidebar-label { opacity: 0; }
.sidebar-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin: 0 12px;
  padding: 10px 2px;
  border-top: 1px solid var(--mx-border);
}
.sidebar-toggle { margin-left: auto; }
.is-collapsed .sidebar-footer { justify-content: center; }
.is-collapsed .sidebar-toggle { margin-left: 0; }
@media (max-height: 620px) {
  .app-sidebar { --sidebar-row-height: 34px; --sidebar-row-padding: 6px; }
  .sidebar-brand { height: 54px; }
  .sidebar-footer { padding-block: 6px; }
}
</style>
