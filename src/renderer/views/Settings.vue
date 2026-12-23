<script setup lang="ts">
import { shallowRef } from 'vue';
import { Server, PanelsTopLeft } from 'lucide-vue-next';
import PageHeading from '../components/ui/PageHeading.vue';
import SegmentedChoice from '../components/ui/SegmentedChoice.vue';
import ConnectionSettings from '../components/settings/ConnectionSettings.vue';
import AppearanceSettings from '../components/AppearanceSettings.vue';
import AppUpdateSettings from '../components/updates/AppUpdateSettings.vue';

const sections = [
  { value: 'connection', label: 'Подключение', icon: Server },
  { value: 'appearance', label: 'Оформление', icon: PanelsTopLeft },
] as const;
const section = shallowRef<typeof sections[number]['value']>('connection');
</script>

<template>
  <div class="mx-page mx-auto max-w-4xl">
    <PageHeading title="Настройки">
      <SegmentedChoice v-model="section" name="settings-section" label="Раздел настроек" hide-label :options="sections" />
    </PageHeading>
    <ConnectionSettings v-show="section === 'connection'" />
    <AppearanceSettings v-show="section === 'appearance'" />
    <AppUpdateSettings />
  </div>
</template>
