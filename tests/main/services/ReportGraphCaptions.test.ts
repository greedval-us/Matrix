import assert from 'node:assert/strict';
import test from 'node:test';
import { reportGraphEdgeCaptions } from '../../../src/renderer/utils/reportGraphCaptions.ts';

const measure = (text: string) => [...text].length * 7;

test('edge captions prefer the source name, include additional sources and reserve padding', () => {
  assert.deepEqual(reportGraphEdgeCaptions(['Тестовый архив', 'Контакты'], [3, 11], measure), [
    { text: 'Тестовый архив +1', width: 137 },
    { text: 'Базы 3, 11', width: 88 },
  ]);
});

test('edge captions shorten wide names without splitting a grapheme or removing the extra count', () => {
  const wide = '👩🏽‍💻';
  const name = wide.repeat(14);
  const [caption] = reportGraphEdgeCaptions([name, 'А', 'Б'], [1, 2, 3], measure);
  assert.ok(caption);
  assert.ok(caption.text.endsWith('… +2'));
  const prefix = caption.text.slice(0, -4);
  assert.ok(prefix.length > 0 && prefix.length < name.length);
  assert.equal(prefix, wide.repeat(prefix.length / wide.length));
  assert.equal(caption.width, measure(caption.text) + 18);
});

test('legend fallback is bounded and handles missing information and repeated captions', () => {
  assert.deepEqual(reportGraphEdgeCaptions([], [], measure), []);
  assert.deepEqual(reportGraphEdgeCaptions(['База 7'], [7], measure), [
    { text: 'База 7', width: 60 },
  ]);
  assert.deepEqual(reportGraphEdgeCaptions([null], [12], measure), [
    { text: 'База 12', width: 67 },
  ]);
  assert.deepEqual(reportGraphEdgeCaptions(['Архив'], [], measure), [{ text: 'Архив', width: 53 }]);
  assert.deepEqual(reportGraphEdgeCaptions([], [1, 4, 7, 8, 11], measure), [
    { text: 'Базы 1, 4 +3', width: 102 },
  ]);
});
