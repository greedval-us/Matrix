import { key as translations } from '../../shared/constants/translateKey.ts';

export function normalizeKey(rawKey: unknown) {
  if (!rawKey) return '';
  return String(rawKey).trim().toLowerCase().replace(/\s+/g, '_').replace(/-+/g, '_');
}

const labels: Readonly<Record<string, string>> = translations;

export function translate(rawKey: string) {
  const norm = normalizeKey(rawKey);
  return labels[norm] || rawKey;
}
