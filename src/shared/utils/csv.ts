export function encodeCsvCell(value: unknown, alwaysQuote = false) {
  const text = String(value ?? '');
  return alwaysQuote || /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const CSV_BOM = '\uFEFF';

export function encodeCsvLine(values: readonly unknown[], alwaysQuote = false) {
  return values.map(value => encodeCsvCell(value, alwaysQuote)).join(',');
}
