export function nonEmptyResultFields<T>(fields: [string, T][]): [string, T][] {
  return (fields ?? []).filter(
    ([, value]) => value != null && (typeof value !== 'string' || value.trim() !== ''),
  );
}

type ResultFields<T> = readonly [string, T][];
type FieldLabels = Readonly<Record<string, string>>;

export function resultFieldLabel(key: string, labels?: FieldLabels) {
  return labels && Object.hasOwn(labels, key) ? labels[key] || key : key;
}

export function resultColumns(rows: readonly ResultFields<unknown>[]) {
  const columns = new Set<string>();
  for (const fields of rows) for (const [key] of fields) columns.add(key);
  return [...columns];
}

export function alignResultRow<T>(columns: readonly string[], fields: ResultFields<T>) {
  const values = new Map(fields);
  return columns.map(key => values.get(key));
}

export function formatTextRow(fields: ResultFields<unknown>, labels?: FieldLabels) {
  let output = '';
  for (const [key, value] of fields) output += `${resultFieldLabel(key, labels)} = ${value ?? ''}\n`;
  return output + '\n';
}
