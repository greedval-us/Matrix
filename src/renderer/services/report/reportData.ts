// A report can be rendered before all rows have their source metadata.
export interface ReportRow {
  fields?: readonly (readonly unknown[] | null)[] | null | undefined;
  sources?: readonly unknown[];
}

export interface AggregateItem {
  value: string;
  count: string | number | boolean;
}

export interface ReportData {
  seedQuery?: Readonly<Record<string, string>>;
  records?: readonly (ReportRow | null)[];
  identifiers?: readonly { field: string; value: string; sources?: readonly string[] }[];
  aggregates?: readonly {
    key: string;
    items: readonly AggregateItem[];
    sources?: readonly string[];
  }[];
}

export interface ReportDocument extends ReportData {
  createdAt: string;
  complete: boolean;
  cancelled: boolean;
  warnings?: readonly string[];
  queries?: readonly { id: string; error?: string }[];
  sources?: readonly { id: string; name: string }[];
}

export function reportList<T>(value: readonly T[] | null | undefined): readonly T[] {
  return Array.isArray(value) ? value : [];
}
