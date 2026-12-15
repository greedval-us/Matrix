// @ts-check
import { withCleanup } from './withCleanup.ts';

// Normal search owns one client; batch search owns one client around multiple queries.
/**
 * @template T
 * @param {{createClient(id: string | number): Promise<unknown>, destroyClient(id: string | number): Promise<unknown>}} service
 * @param {string | number} id
 * @param {() => Promise<T>} run
 * @param {{onCleanupError?: (error: unknown) => void}} [options]
 */
export async function withSearchClient(service, id, run, { onCleanupError } = {}) {
  return withCleanup(async () => {
    await service.createClient(id);
    return run();
  }, () => service.destroyClient(id), onCleanupError);
}
