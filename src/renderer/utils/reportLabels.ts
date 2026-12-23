import { resultFieldLabel } from '../../shared/utils/resultFields.ts';
import { key as labels } from '../../shared/constants/translateKey.ts';
import type { ReportSeed } from '../services/report/reportTypes';

export function reportFieldLabel(field: string) {
  return resultFieldLabel(field, labels);
}

export function reportQueryLabel(query: ReportSeed = {}) {
  return Object.entries(query).filter(([, value]) => value)
    .map(([field, value]) => `${reportFieldLabel(field)}: ${value}`).join(' · ');
}

export function reportSourceLabels(sources: readonly { id: string; name?: string }[] = []) {
  const labels = new Map<string, string>();
  for (const source of sources) {
    const id = String(source.id);
    labels.set(id, String(source.name ?? '').trim() ? String(source.name) : id);
  }
  const counts = new Map<string, number>();
  for (const name of labels.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  for (const [id, name] of labels) {
    if (counts.get(name) !== 1) labels.set(id, `${name} (${id})`);
  }
  return labels;
}
