<script setup lang="ts">
import { useTabStore } from '../../stores/tabStore';
import SidebarItem from '@/renderer/components/ui/SidebarItem.vue';
import { navigation } from '../../constants/navigation.ts';

defineProps({ collapsed: Boolean });
const tabs = useTabStore();
const sections = navigation.filter(item => item.to !== '/info');
</script>

<template>
  <nav class="flex flex-col gap-[3px] px-2" aria-label="Основная навигация">
    <template v-for="item in sections" :key="item.to">
      <hr v-if="'startsGroup' in item && item.startsGroup" class="mx-2 my-1.5 border-matrix-border" />
      <SidebarItem :to="item.to" :icon="item.icon" :label="item.label" :collapsed="collapsed"
        :count="item.to === '/search' ? tabs.state.tabs.length : 0" />
    </template>
  </nav>
</template>
