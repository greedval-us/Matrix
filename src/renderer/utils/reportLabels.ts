import { key as labels } from '../../shared/constants/translateKey.js';
import type { ReportSeed } from '../services/report/reportTypes';

const fieldLabels: Readonly<Record<string, string>> = labels;

export function reportFieldLabel(field: string) {
  return Object.hasOwn(fieldLabels, field) ? fieldLabels[field] || field : field;
}

export function reportQueryLabel(query: ReportSeed = {}) {
  return Object.entries(query).filter(([, value]) => value)
    .map(([field, value]) => `${reportFieldLabel(field)}: ${value}`).join(' · ');
}
