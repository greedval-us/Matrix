import assert from 'node:assert/strict';
import test from 'node:test';
import { placeReportGraphLabels, routeReportGraphEdge } from '../../../src/renderer/utils/reportGraphLabels.js';

test('graph labels prefer their earliest free positions in priority order', () => {
  const labels = placeReportGraphLabels([
    { id: 'selected', x: 64, y: 52, width: 44, height: 16, offsets: [[0, 0], [0, 26]] },
    { id: 'other', x: 74, y: 52, width: 38, height: 16, offsets: [[0, 26], [0, 0], [54, 0]] },
    { id: 'hidden', x: 64, y: 52, width: 44, height: 16, offsets: [[0, 0], [0, 26]] },
  ], { width: 160, height: 130 }, [{ x: 64, y: 52, width: 18, height: 18 }]);

  assert.deepEqual([...labels], [
    ['selected', { x: 64, y: 78 }],
    ['other', { x: 128, y: 52 }],
  ]);
});

test('graph labels stay within the viewport and keep space between nearby rectangles', () => {
  const labels = placeReportGraphLabels([
    { id: 'sliver', x: 10, y: 25, width: 40, height: 14, offsets: [[0, 0], [16, 0]] },
    { id: 'nearby', x: 60, y: 25, width: 26, height: 14, offsets: [[0, 0], [4, 0]] },
    { id: 'clipped', x: 70, y: 70, width: 30, height: 20, offsets: [[0, 0]] },
  ], { width: 90, height: 80 });

  assert.deepEqual([...labels], [
    ['sliver', { x: 26, y: 25 }],
    ['nearby', { x: 64, y: 25 }],
  ]);
});

test('an edge uses its first fitting caption and represents its source group once', () => {
  const label = { id: 'edge-1', group: 'source-A', x: 46, y: 20, height: 20, offsets: [[0, 0]] };
  const full = { text: 'Long source name', width: 120 };
  const compact = { text: 'База 1', width: 52 };
  const positions = placeReportGraphLabels([
    { ...label, caption: full, width: full.width },
    { ...label, caption: compact, width: compact.width },
    { ...label, id: 'edge-2', x: 140, caption: compact, width: compact.width },
  ], { width: 200, height: 80 });
  assert.deepEqual([...positions], [['edge-1', { x: 46, y: 20, caption: compact }]]);
});

test('a displaced caption stays on its own curved edge while inline captions keep straight paths', () => {
  const edge = { start: { x: 10, y: 30 }, end: { x: 210, y: 30 }, path: 'M 10 30 L 210 30' };
  assert.equal(routeReportGraphEdge(edge, { x: 110, y: 30 }), edge.path);
  assert.equal(routeReportGraphEdge(edge, { x: 60, y: 45 }), 'M 10 30 Q 110 70 210 30');
});
