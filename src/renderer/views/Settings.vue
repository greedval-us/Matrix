<script setup lang="ts">
import { onMounted } from 'vue';
import { ShieldCheck, ShieldAlert, Wifi, RefreshCw, Check } from 'lucide-vue-next';
import PageHeading from '../components/ui/PageHeading.vue';
import AppUpdateSettings from '../components/updates/AppUpdateSettings.vue';
import { useConnectionSettings } from '../composables/useConnectionSettings.ts';
import { formatIndexStatus } from '../composables/useIndexStatus.ts';
import { DEFAULT_SERVER_CONFIG } from '../../shared/constants/serverConfig.js';

const { config, indexStatus, loading, saving, testing, message, error, busy,
  certificateLabel, loadConfig, saveConfig, testConnection } = useConnectionSettings();
onMounted(loadConfig);
</script>

<template>
  <div class="mx-page mx-auto max-w-4xl">
    <PageHeading title="Настройки" />
    <form class="mx-panel p-5 md:p-7" aria-labelledby="connection-title" @submit.prevent="saveConfig">
      <h2 id="connection-title" class="mb-5 text-base font-semibold">Подключение к серверу</h2>
      <p v-if="loading" role="status" class="mb-4 text-sm text-matrix-muted">Загружаем настройки…</p>
      <fieldset :disabled="busy" class="grid gap-4 sm:grid-cols-2">
        <label class="space-y-2 text-sm">
          <span class="block font-medium text-matrix-secondary">Адрес и порт</span>
          <input
            v-model.trim="config.endpoint"
            required
            :placeholder="DEFAULT_SERVER_CONFIG.endpoint"
            class="mx-input"
            autocomplete="off"
          />
        </label>
        <label class="space-y-2 text-sm">
          <span class="flex items-baseline justify-between gap-2 font-medium text-matrix-secondary">
            API-ключ
            <span v-if="config.hasApiKey" class="text-xs font-normal text-matrix-muted">Сохранён</span>
          </span>
          <input
            v-model="config.apiKey"
            type="password"
            autocomplete="off"
            :placeholder="
              config.hasApiKey ? 'Оставьте пустым, чтобы сохранить ключ' : 'Введите ключ доступа'
            "
            class="mx-input"
          />
        </label>
      </fieldset>
      <p v-if="!loading" class="mt-4 flex items-center gap-2 text-sm text-matrix-muted">
        <component :is="config.hasBundledCertificate ? ShieldCheck : ShieldAlert" aria-hidden="true"
          class="h-4 w-4 shrink-0" :class="{ 'text-matrix-accent': config.hasBundledCertificate }" />
        {{ certificateLabel }}
      </p>
      <div class="mt-5 flex flex-wrap gap-2 border-t border-matrix-border pt-4">
        <button type="submit" :disabled="busy" class="mx-button mx-button-primary">
          <Check aria-hidden="true" class="h-4 w-4" />{{ saving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
        <button type="button" :disabled="busy" class="mx-button" @click="testConnection">
          <RefreshCw v-if="testing" aria-hidden="true" class="h-4 w-4 animate-spin" />
          <Wifi v-else aria-hidden="true" class="h-4 w-4" />
          {{ testing ? 'Подключаемся…' : 'Проверить соединение' }}
        </button>
      </div>
      <div v-if="message" role="status" class="mx-alert mx-success mt-4 text-sm">
        <p>{{ message }}</p>
        <dl v-if="indexStatus" class="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-matrix-secondary">
          <div class="flex gap-1.5">
            <dt>Индекс</dt>
            <dd class="font-medium">{{ formatIndexStatus(indexStatus.status) }}</dd>
          </div>
          <div class="flex gap-1.5">
            <dt>Готовность</dt>
            <dd class="font-medium tabular-nums">
              {{ Number(indexStatus.progress_percent || 0).toLocaleString('ru-RU', { maximumFractionDigits: 1 }) }}%
              ({{ indexStatus.indexed_shards }} / {{ indexStatus.total_shards }})
            </dd>
          </div>
        </dl>
      </div>
      <p v-if="error" role="alert" class="mx-alert mt-4 text-sm">{{ error }}</p>
    </form>
    <AppUpdateSettings />
  </div>
</template>
