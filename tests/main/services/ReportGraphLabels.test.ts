import { required } from './RendererFixtures.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  placeReportGraphLabels,
  routeReportGraphEdge,
} from '../../../src/renderer/utils/reportGraphLabels.ts';
import { placeGraphAnnotations } from '../../../src/renderer/utils/reportGraphAnnotations.ts';

test('dense overview shares a source badge, while selection reserves it for the active edge', () => {
  const size = { width: 600, height: 400 };
  const nodes = [1, 2, 3, 4].map((id) => ({
    id,
    x: id % 2 ? 80 : 520,
    y: id <= 2 ? 100 : 300,
    width: 70,
    height: 20,
    priority: 1,
  }));
  const edges = [0, 2].map((i) => ({
    id: String(i),
    from: i + 1,
    to: i + 2,
    start: required(nodes[i]),
    end: required(nodes[i + 1]),
    x: 300,
    y: required(nodes[i]).y,
    length: 440,
    sourceGroup: 'A',
    sourceCount: 1,
    captions: [{ text: 'Archive', width: 88 }],
    active: false,
  }));
  const overview = placeGraphAnnotations(nodes, edges, size, {
    dense: true,
    overview: true,
    hasSelection: false,
  });
  assert.equal(overview.get('0')?.caption?.text, 'Archive');
  assert.equal(overview.has('2'), false);
  required(edges[1]).active = true;
  const selected = placeGraphAnnotations(nodes, edges, size, {
    dense: true,
    overview: true,
    hasSelection: true,
  });
  assert.equal(selected.has('0'), false);
  assert.equal(selected.get('2')?.caption?.text, 'Archive');
  for (const { id } of nodes) assert.deepEqual(selected.get(id), overview.get(id));
});

test('a loop puts its source above the node and its value below', () => {
  const node = { id: 1, x: 160, y: 120, width: 90, height: 19, priority: 0 };
  const loop = {
    id: 'loop',
    from: 1,
    to: 1,
    start: node,
    end: node,
    length: 0,
    x: node.x,
    y: node.y - 46,
    sourceGroup: 'A',
    sourceCount: 1,
    captions: [{ text: 'Archive', width: 80 }],
    active: true,
  };
  const positions = placeGraphAnnotations(
    [node],
    [loop],
    { width: 340, height: 240 },
    { dense: false, overview: false, hasSelection: true },
  );
  assert.ok(required(positions.get(1)).y > node.y);
  assert.ok(required(positions.get('loop')).y < node.y);
});

test('graph labels prefer their earliest free positions in priority order', () => {
  const labels = placeReportGraphLabels(
    [
      {
        id: 'selected',
        x: 64,
        y: 52,
        width: 44,
        height: 16,
        offsets: [
          [0, 0],
          [0, 26],
        ],
      },
      {
        id: 'other',
        x: 74,
        y: 52,
        width: 38,
        height: 16,
        offsets: [
          [0, 26],
          [0, 0],
          [54, 0],
        ],
      },
      {
        id: 'hidden',
        x: 64,
        y: 52,
        width: 44,
        height: 16,
        offsets: [
          [0, 0],
          [0, 26],
        ],
      },
    ],
    { width: 160, height: 130 },
    [{ x: 64, y: 52, width: 18, height: 18 }],
  );

  assert.deepEqual(
    [...labels],
    [
      ['selected', { x: 64, y: 78 }],
      ['other', { x: 128, y: 52 }],
    ],
  );
});

test('graph labels stay within the viewport and keep space between nearby rectangles', () => {
  const labels = placeReportGraphLabels(
    [
      {
        id: 'sliver',
        x: 10,
        y: 25,
        width: 40,
        height: 14,
        offsets: [
          [0, 0],
          [16, 0],
        ],
      },
      {
        id: 'nearby',
        x: 60,
        y: 25,
        width: 26,
        height: 14,
        offsets: [
          [0, 0],
          [4, 0],
        ],
      },
      { id: 'clipped', x: 70, y: 70, width: 30, height: 20, offsets: [[0, 0]] },
    ],
    { width: 90, height: 80 },
  );

  assert.deepEqual(
    [...labels],
    [
      ['sliver', { x: 26, y: 25 }],
      ['nearby', { x: 64, y: 25 }],
    ],
  );
});

test('an edge uses its first fitting caption and represents its source group once', () => {
  const label: Omit<Parameters<typeof placeReportGraphLabels>[0][number], 'width'> = {
    id: 'edge-1',
    group: 'source-A',
    x: 46,
    y: 20,
    height: 20,
    offsets: [[0, 0]],
  };
  const full = { text: 'Long source name', width: 120 };
  const compact = { text: 'База 1', width: 52 };
  const positions = placeReportGraphLabels(
    [
      { ...label, caption: full, width: full.width },
      { ...label, caption: compact, width: compact.width },
      { ...label, id: 'edge-2', x: 140, caption: compact, width: compact.width },
    ],
    { width: 200, height: 80 },
  );
  assert.deepEqual([...positions], [['edge-1', { x: 46, y: 20, caption: compact }]]);
});

test('a displaced caption stays on its own curved edge while inline captions keep straight paths', () => {
  const edge = { start: { x: 10, y: 30 }, end: { x: 210, y: 30 }, path: 'M 10 30 L 210 30' };
  assert.equal(routeReportGraphEdge(edge, { x: 110, y: 30 }), edge.path);
  assert.equal(routeReportGraphEdge(edge, { x: 60, y: 45 }), 'M 10 30 Q 110 70 210 30');
});
