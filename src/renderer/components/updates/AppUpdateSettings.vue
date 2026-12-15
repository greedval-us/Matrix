<script setup lang="ts">
import { Download, RefreshCw } from 'lucide-vue-next';
import { useAppUpdates } from '../../composables/useAppUpdates.ts';

const { state, supported, loaded, hasUpdate, error, busy, statusMessage, check, openDialog } = useAppUpdates();
</script>

<template>
  <section aria-labelledby="app-updates-title" class="mx-panel mt-4 p-5 md:p-7">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <div class="flex flex-wrap items-baseline gap-x-3">
          <h2 id="app-updates-title" class="text-base font-semibold text-matrix-text">Обновления</h2>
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
