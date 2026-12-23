import type { TabId } from '../../../shared/ipc/search';
import { withCleanup } from './withCleanup.ts';

// Normal search owns one client; batch search owns one client around multiple queries.
interface SearchSession {
  createClient(id: TabId): Promise<unknown>;
  destroyClient(id: TabId): Promise<unknown>;
}

export async function withSearchClient<T>(
  service: SearchSession,
  id: TabId,
  run: () => Promise<T>,
  { onCleanupError }: { onCleanupError?: (error: unknown) => void } = {},
) {
  return withCleanup(
    async () => {
      await service.createClient(id);
      return run();
    },
    () => service.destroyClient(id),
    onCleanupError,
  );
}
