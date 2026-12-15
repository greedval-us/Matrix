// Cleanup always runs, even when acquisition fails. Only a successful request
// can turn into a cleanup failure. Some callers keep the result and show a warning.
export async function withCleanup<T>(
  run: () => Promise<T>,
  cleanup: () => unknown,
  onCleanupError?: (error: unknown) => void,
): Promise<T> {
  let completed = false;
  try {
    const result = await run();
    completed = true;
    return result;
  } finally {
    try {
      await cleanup();
    } catch (error) {
      if (completed) {
        if (!onCleanupError) throw error;
        onCleanupError(error);
      }
    }
  }
}
