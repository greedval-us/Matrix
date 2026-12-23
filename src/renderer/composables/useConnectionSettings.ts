import { errorMessage } from '../utils/errorMessage.ts';
import type { IndexStatus, PublicConfig } from '../../shared/ipc/search';
import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import { DEFAULT_SERVER_CONFIG } from '../../shared/constants/serverConfig.ts';
import { useSearchStore } from '../stores/searchStore.ts';

type ConnectionForm = Pick<PublicConfig, 'endpoint' | 'hasApiKey' | 'hasBundledCertificate'> & { apiKey: string };
type ConnectionApi = Pick<ReturnType<typeof useSearchStore>, 'getConfig' | 'setConfig' | 'testConnection'>;

export function useConnectionSettings({ searchAPI = useSearchStore() }: { searchAPI?: ConnectionApi } = {}) {
  const config = ref<ConnectionForm>({ endpoint: DEFAULT_SERVER_CONFIG.endpoint, apiKey: '', hasApiKey: false, hasBundledCertificate: false });
  const savedEndpoint = shallowRef(config.value.endpoint);
  const dirty = computed(() => config.value.endpoint !== savedEndpoint.value || config.value.apiKey !== '');
  const indexStatus = shallowRef<IndexStatus | null>(null);
  const loading = shallowRef(true);
  const saving = shallowRef(false);
  const testing = shallowRef(false);
  const message = shallowRef('');
  const error = shallowRef('');
  const busy = computed(() => loading.value || saving.value || testing.value);
  const certificateLabel = computed(() => config.value.hasBundledCertificate
    ? 'Встроенный сертификат'
    : 'Встроенный сертификат отсутствует');

  function draftConfig() {
    const { endpoint, apiKey } = config.value;
    return { endpoint, apiKey };
  }

  function applyConfig(value: PublicConfig) {
    savedEndpoint.value = value.endpoint;
    config.value = { ...config.value, ...value, apiKey: '' };
  }

  function showError(reason: unknown) {
    error.value = errorMessage(reason);
  }

  async function loadConfig() {
    try {
      applyConfig(await searchAPI.getConfig());
    } catch (reason) {
      showError(reason);
    } finally {
      loading.value = false;
    }
  }

  function clearFeedback() {
    message.value = '';
    error.value = '';
    indexStatus.value = null;
  }

  watch([() => config.value.endpoint, () => config.value.apiKey], clearFeedback, { flush: 'sync' });

  function resetDraft() {
    if (busy.value) return;
    config.value.endpoint = savedEndpoint.value;
    config.value.apiKey = '';
    clearFeedback();
  }

  function beginAction(flag: Ref<boolean>) {
    flag.value = true;
    clearFeedback();
  }

  async function saveConfig() {
    if (busy.value) return;
    beginAction(saving);
    try {
      applyConfig(await searchAPI.setConfig(draftConfig()));
      message.value = 'Настройки подключения сохранены';
    } catch (reason) {
      showError(reason);
    } finally {
      saving.value = false;
    }
  }

  async function testConnection() {
    if (busy.value) return;
    beginAction(testing);
    try {
      indexStatus.value = await searchAPI.testConnection(draftConfig());
      message.value = 'Соединение с сервером установлено';
    } catch (reason) {
      showError(reason);
    } finally {
      testing.value = false;
    }
  }

  return { config, dirty, resetDraft, indexStatus, loading, saving, testing, message, error, busy,
    certificateLabel, loadConfig, saveConfig, testConnection };
}
