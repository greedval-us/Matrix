import type { UpdateState } from '../../../shared/ipc/desktop';

export type UpdateAction = 'check' | 'download' | 'cancel' | 'install' | 'saveCopy';

export function sameRelease(previous: UpdateState, next: UpdateState) {
  return previous.release?.version === next.release?.version && previous.release?.sha256 === next.release?.sha256;
}

export function installationFailedFor(previous: UpdateState, next: UpdateState, failed: boolean) {
  if (!next.release || !sameRelease(previous, next)) return false;
  if (['available', 'downloading', 'installing', 'idle'].includes(next.status)) return false;
  return failed || (previous.status === 'installing' && next.status === 'ready' && Boolean(next.error));
}

export function updateBusy(state: UpdateState, pending: UpdateAction | '') {
  return Boolean(pending) || ['checking', 'downloading', 'installing'].includes(state.status);
}

export function canRunUpdate(name: UpdateAction, state: UpdateState, pending: UpdateAction | '') {
  if (name === 'cancel') return state.status === 'downloading' && pending !== 'cancel';
  if (updateBusy(state, pending)) return false;
  if (name === 'check') return true;
  if (!state.release) return false;
  return name !== 'install' || (state.status === 'ready' && state.canInstall);
}

interface Presentation {
  state: UpdateState;
  loaded: boolean;
  supported: boolean;
  pendingAction: UpdateAction | '';
  error: string;
}

export function updateStatusMessage({ state, loaded, supported, pendingAction, error }: Presentation) {
  if (!loaded) return 'Получаем сведения об обновлениях…';
  if (!supported) return 'Проверка обновлений доступна в приложении.';
  if (state.status === 'installing') return 'Устанавливаем обновление и перезапускаем приложение…';
  if (state.status === 'downloading') return `Загрузка обновления: ${Math.round(state.progress)}%`;
  if (state.status === 'checking' || pendingAction === 'check') return 'Проверяем обновления…';
  if (state.status === 'ready') return `Версия ${state.release?.version || ''} готова к установке.`;
  if (state.release) return `Доступна новая версия ${state.release.version}.`;
  if (error) return 'Не удалось проверить обновления.';
  if (state.checkedAt) return 'Новых версий на сервере не найдено.';
  return 'Обновления проверяются автоматически.';
}
