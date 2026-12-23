const MAX_TEXT_WIDTH = 140;
const HORIZONTAL_PADDING = 9;
const MAX_LEGEND_NUMBERS = 2;
const graphemes = new Intl.Segmenter('ru', { granularity: 'grapheme' });

type MeasureText = (text: string) => number;

function namedCaption(name: string, suffix: string, measure: MeasureText) {
  if (measure(name + suffix) <= MAX_TEXT_WIDTH) return name + suffix;

  const ending = '…' + suffix;
  let prefix = '';
  for (const { segment } of graphemes.segment(name)) {
    if (measure(prefix + segment + ending) > MAX_TEXT_WIDTH) break;
    prefix += segment;
  }
  return prefix.trimEnd() + ending;
}

export function reportGraphEdgeCaptions(
  names: (string | null)[] = [],
  numbers: number[] = [],
  measure: MeasureText,
) {
  const count = Math.max(names.length, numbers.length);
  const captions = [];
  const caption = (text: string) => ({
    text,
    width: Math.ceil(measure(text)) + 2 * HORIZONTAL_PADDING,
  });
  const name = names.find((value) => typeof value === 'string' && value.trim());
  if (name) {
    const suffix = count > 1 ? ` +${count - 1}` : '';
    captions.push(caption(namedCaption(name.trim().replace(/\s+/gu, ' '), suffix, measure)));
  }

  const visible = numbers
    .filter((number) => Number.isInteger(number) && number > 0)
    .slice(0, MAX_LEGEND_NUMBERS);
  if (visible.length) {
    const extra = count - visible.length;
    const label = count === 1 ? 'База' : 'Базы';
    const compact = caption(`${label} ${visible.join(', ')}${extra ? ` +${extra}` : ''}`);
    if (!captions[0] || compact.width < captions[0].width) captions.push(compact);
  }
  return captions;
}
