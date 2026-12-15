export const WINDOW_ROWS = 36;
export const SHIFT_ROWS = WINDOW_ROWS / 2;

// Positions shown to the user are one-based. The disk reader expects a zero-based offset.
export function searchWindowStart(position: number, count: number): number | null {
  if (!Number.isSafeInteger(position) || position < 1 || position > count) return null;
  const centered = position - 1 - SHIFT_ROWS;
  return Math.max(0, Math.min(centered, count - WINDOW_ROWS));
}
