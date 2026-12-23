export const SOURCE_AVAILABLE_TRUST = '1';
export const formatResultCount = (value: string | number | bigint) =>
  Number(value || 0).toLocaleString('ru-RU');

const filePlural = new Intl.PluralRules('ru-RU');
export function formatFileCount(count: number) {
  const form = filePlural.select(count);
  const noun = form === 'one' ? 'файл' : form === 'few' ? 'файла' : 'файлов';
  return `${formatResultCount(count)} ${noun}`;
}
