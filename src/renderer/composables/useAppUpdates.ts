import type { UpdateState } from '../../shared/ipc/desktop';
import { computed, onMounted, onUnmounted, readonly, shallowRef } from 'vue';
import { getUpdateApi } from '../infrastructure/desktopApi.ts';
import { subscribeToUpdates } from '../services/updates/updateSubscription.ts';
import {
  canRunUpdate, installationFailedFor, sameRelease, updateBusy, updateStatusMessage, type UpdateAction,
} from '../services/updates/updatePolicy.ts';

export function createAppUpdatesController({ getApi = getUpdateApi } = {}) {
  const state = shallowRef<UpdateState>({ status: 'idle', currentVersion: '', release: null,
    canInstall: false, progress: 0, error: '', checkedAt: null });
  const supported = shallowRef(false);
  const loaded = shallowRef(false);
  const active = shallowRef<{ name: UpdateAction } | null>(null);
  const pendingAction = computed(() => active.value?.name ?? '');
  const localError = shallowRef('');
  const message = shallowRef('');
  const dialogOpen = shallowRef(false);
  const installationFailed = shallowRef(false);
  const hasUpdate = computed(() => Boolean(state.value.release));
  const showManualDownload = computed(() => hasUpdate.value
    && (!state.value.canInstall || installationFailed.value && state.value.status === 'ready'));
  const error = computed(() => localError.value || state.value.error || '');
  const busy = computed(() => updateBusy(state.value, pendingAction.value));
  const statusMessage = computed(() => updateStatusMessage({
    state: state.value, loaded: loaded.value, supported: supported.value,
    pendingAction: pendingAction.value, error: error.value,
  }));

  let api: ReturnType<typeof getUpdateApi> | undefined;
  let consumers = 0;
  let unsubscribe: (() => void) | undefined;

  function applyState(value: UpdateState) {
    if (!value || typeof value.status !== 'string') return;
    const previous = state.value;
    const next = { ...previous, ...value, progress: Math.min(100, Math.max(0, Number(value.progress) || 0)) };
    installationFailed.value = installationFailedFor(previous, next, installationFailed.value);
    if (!sameRelease(previous, next)) message.value = '';
    state.value = next;
    localError.value = '';
    loaded.value = true;
    if (!next.release) dialogOpen.value = false;
  }

  function start() {
    loaded.value = false;
    localError.value = '';
    try {
      const bridge = getApi();
      if (typeof bridge.getState !== 'function') throw new Error('Update API unavailable');
      unsubscribe = subscribeToUpdates(bridge, {
        receive: applyState,
        fail(reason) { localError.value = reason; loaded.value = true; },
      });
      api = bridge;
      supported.value = true;
    } catch {
      supported.value = false;
      loaded.value = true;
    }
  }

  function connect() {
    if (++consumers === 1) start();
    let disconnected = false;
    return () => {
      if (disconnected) return;
      disconnected = true;
      if (--consumers !== 0) return;
      api = undefined;
      active.value = null;
      unsubscribe?.();
      unsubscribe = undefined;
    };
  }

  async function runAction(name: UpdateAction) {
    if (!api || !canRunUpdate(name, state.value, pendingAction.value)) return;
    const before = state.value;
    const action = { name };
    active.value = action;
    if (name === 'install') installationFailed.value = false;
    localError.value = '';
    message.value = '';
    try {
      const result = await api[name]();
      if (active.value !== action) return;
      if ('saved' in result) {
        if (result.saved && sameRelease(before, state.value)) message.value = 'Файл обновления сохранён.';
      } else if (state.value === before) applyState(result);
    } catch (reason) {
      if (active.value !== action || !sameRelease(before, state.value)) return;
      if (name === 'install') installationFailed.value = true;
      localError.value = reason instanceof Error ? reason.message : 'Не удалось выполнить действие с обновлением.';
    } finally {
      if (active.value === action) active.value = null;
    }
  }

  return { state: readonly(state), supported: readonly(supported), loaded: readonly(loaded),
    pendingAction, message: readonly(message), dialogOpen: readonly(dialogOpen),
    hasUpdate, showManualDownload, error, busy, statusMessage, connect,
    check: () => runAction('check'), download: () => runAction('download'),
    cancel: () => runAction('cancel'), install: () => runAction('install'),
    saveCopy: () => runAction('saveCopy'),
    openDialog: () => { if (hasUpdate.value) dialogOpen.value = true; },
    closeDialog: () => { if (state.value.status !== 'installing') dialogOpen.value = false; },
  };
}

const appUpdates = createAppUpdatesController();

export function useAppUpdates() {
  let disconnect: (() => void) | undefined;
  onMounted(() => { disconnect = appUpdates.connect(); });
  onUnmounted(() => disconnect?.());
  return appUpdates;
}
