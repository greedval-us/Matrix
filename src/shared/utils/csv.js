export function encodeCsvCell(value, alwaysQuote = false) {
  const text = String(value ?? '');
  return alwaysQuote || /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
