<script setup lang="ts">
import SectionTitle from '../ui/SectionTitle.vue';
import { Download, Package, RefreshCw } from 'lucide-vue-next';
import { useAppUpdates } from '../../composables/useAppUpdates.ts';

const { state, supported, loaded, hasUpdate, error, busy, statusMessage, check, openDialog } = useAppUpdates();
</script>

<template>
  <section aria-labelledby="app-updates-title" class="mx-panel mx-panel-body mt-4">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <div class="flex flex-wrap items-center gap-x-3">
          <SectionTitle id="app-updates-title" :icon="Package" title="Обновления" />
          <span v-if="state.currentVersion" class="text-xs text-matrix-muted">Версия {{ state.currentVersion }}</span>
        </div>
        <p v-if="!error || busy || hasUpdate" role="status" class="mt-1 text-sm text-matrix-muted">{{ statusMessage }}</p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="mx-button" :disabled="!loaded || !supported || busy" @click="check">
          <RefreshCw aria-hidden="true" class="h-4 w-4" :class="{ 'animate-spin': state.status === 'checking' }" />Проверить обновления
        </button>
        <button v-if="hasUpdate" type="button" class="mx-button mx-button-primary" aria-haspopup="dialog" @click="openDialog">
          <Download aria-hidden="true" class="h-4 w-4" />Открыть обновление
        </button>
      </div>
    </div>
    <p v-if="error" role="alert" class="mx-alert mt-3 text-sm">{{ error }}</p>
  </section>
</template>
