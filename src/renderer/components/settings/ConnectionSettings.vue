<script setup lang="ts">
import { onMounted } from 'vue';
import { Server, Undo2, ShieldCheck, ShieldAlert, Wifi, RefreshCw, Check } from 'lucide-vue-next';
import SectionTitle from '../ui/SectionTitle.vue';
import { useConnectionSettings } from '../../composables/useConnectionSettings.ts';
import { formatIndexStatus } from '../../composables/useIndexStatus.ts';
import { DEFAULT_SERVER_CONFIG } from '../../../shared/constants/serverConfig.ts';

const { config, dirty, resetDraft, indexStatus, loading, saving, testing, message, error, busy,
  certificateLabel, loadConfig, saveConfig, testConnection } = useConnectionSettings();
onMounted(loadConfig);
</script>

<template>
  <form class="connection-settings mx-panel mx-panel-body" aria-labelledby="connection-title" @submit.prevent="saveConfig">
    <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
      <SectionTitle id="connection-title" :icon="Server" title="Подключение к серверу" />
      <span v-if="dirty" class="draft-indicator" role="status">Есть изменения</span>
    </div>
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
          <span v-if="config.hasApiKey" class="text-xs font-normal text-matrix-muted">{{ config.apiKey ? 'Будет заменён' : 'Сохранён' }}</span>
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
    <p v-if="!loading" class="certificate mt-3 flex items-center gap-2 text-xs text-matrix-muted">
      <component :is="config.hasBundledCertificate ? ShieldCheck : ShieldAlert" aria-hidden="true"
        class="h-4 w-4 shrink-0" :class="{ 'text-matrix-accent': config.hasBundledCertificate }" />
      {{ certificateLabel }}
    </p>
    <div class="mt-5 flex flex-wrap justify-end gap-2 border-t border-matrix-border pt-4">
      <button v-if="dirty" type="button" :disabled="busy" class="mx-text-action mr-auto" @click="resetDraft">
        <Undo2 :size="15" aria-hidden="true" />Отменить правки
      </button>
      <button type="button" :disabled="busy || !config.endpoint" class="mx-button" @click="testConnection">
        <RefreshCw v-if="testing" aria-hidden="true" class="h-4 w-4 animate-spin" />
        <Wifi v-else aria-hidden="true" class="h-4 w-4" />
        {{ testing ? 'Подключаемся…' : 'Проверить соединение' }}
      </button>
      <button type="submit" :disabled="busy || !dirty || !config.endpoint" class="mx-button mx-button-primary">
        <RefreshCw v-if="saving" aria-hidden="true" class="h-4 w-4 animate-spin" />
        <Check v-else aria-hidden="true" class="h-4 w-4" />{{ saving ? 'Сохраняем…' : 'Сохранить' }}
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
</template>

<style scoped>
.draft-indicator {
  padding: 4px 9px;
  border-radius: 7px;
  font-size: 12px;
  color: rgb(var(--mx-warning-rgb));
  background: var(--mx-warning-surface);
}
.certificate { overflow-wrap: anywhere; }
</style>
