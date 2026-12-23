import type { Report, ReportProgress } from '../../../src/renderer/services/report/reportTypes';

type Fixture = Partial<Omit<Report, 'stats' | 'aggregates' | 'records'>> & {
  stats?: Partial<Report['stats']>;
  aggregates?: Partial<Report['aggregates'][number]>[];
  records?: Partial<Report['records'][number]>[];
};

export function fixtureReport({ stats, records, aggregates, ...overrides }: Fixture = {}): Report {
  const rows = records ?? [
    { id: 'record-1', fields: [['number', '70000000000']], sources: ['source-1'] },
  ];
  return {
    seedQuery: { number: '70000000000' },
    createdAt: '2026-10-10T10:00:00Z',
    queries: [],
    records: rows.map((row, index) => ({
      id: String(index),
      fields: [],
      sources: [],
      queryIds: [],
      sourceRecordIds: [],
      ...row,
    })),
    aggregates: (aggregates ?? []).map((item, index) => ({
      id: String(index),
      key: '',
      items: [],
      sources: [],
      queryIds: [],
      ...item,
    })),
    graph: { nodes: [], edges: [], sources: [], compact: false },
    identifiers: [{ field: 'number', value: '70000000000', sources: ['source-1'] }],
    sources: [{ id: 'source-1', name: 'Тестовый источник', info: '' }],
    stats: {
      queries: 1,
      records: rows.length,
      sources: 1,
      identifiers: 1,
      duplicates: 0,
      pendingQueries: 0,
      aggregates: aggregates?.length ?? 0,
      aggregateDuplicates: 0,
      ...stats,
    },
    warnings: [],
    complete: true,
    cancelled: false,
    ...overrides,
  };
}

export function progress(records: number): ReportProgress {
  const { stats, graph, warnings } = fixtureReport({ stats: { records } });
  return { type: 'query-completed', stats, graph, warnings };
}
