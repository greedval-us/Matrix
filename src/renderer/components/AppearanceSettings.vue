<script setup lang="ts">
import { PanelsTopLeft, Rows2, Rows3 } from 'lucide-vue-next';
import { useAppearance } from '../composables/useAppearance.ts';
import ThemePicker from './settings/ThemePicker.vue';
import SectionTitle from './ui/SectionTitle.vue';
import SegmentedChoice from './ui/SegmentedChoice.vue';

const { appearance, density, setAppearance, setDensity } = useAppearance();
const densities = [
  { value: 'compact', label: 'Компактно', icon: Rows3 },
  { value: 'comfortable', label: 'Свободно', icon: Rows2 },
] as const;
</script>

<template>
  <section aria-labelledby="appearance-title" class="mx-panel mx-panel-body">
    <SectionTitle id="appearance-title" title="Внешний вид" :icon="PanelsTopLeft" />
    <p class="mt-1 text-xs text-matrix-muted">Тема и плотность применяются сразу и сохраняются на этом устройстве.</p>
    <ThemePicker :model-value="appearance" :density="density" @update:model-value="setAppearance" />
    <SegmentedChoice class="border-t border-matrix-border pt-3" label="Плотность" :options="densities"
      :model-value="density" @update:model-value="setDensity" />
  </section>
</template>
