import type { DesktopApi, UpdateState } from '../../../shared/ipc/desktop';

interface Observer {
  receive(state: UpdateState): void;
  fail(message: string): void;
}

// An IPC event supersedes the initial read, including a late rejection of that read.
export function subscribeToUpdates(api: DesktopApi['updateAPI'], observer: Observer) {
  let closed = false;
  let received = false;
  const unsubscribe = api.onState(value => {
    if (closed) return;
    received = true;
    observer.receive(value);
  });

  async function loadInitial() {
    try {
      const value = await api.getState();
      if (!closed && !received) observer.receive(value);
    } catch (reason) {
      if (!closed && !received) {
        observer.fail(reason instanceof Error ? reason.message : 'Не удалось получить сведения об обновлении.');
      }
    }
  }
  void loadInitial();
  return () => {
    closed = true;
    unsubscribe();
  };
}
