import { required } from './RendererFixtures.ts';
import type { Point, Link } from '../../../src/renderer/utils/reportGraphGeometry.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createReportGraphLayout } from '../../../src/renderer/utils/reportGraphLayout.ts';

test('independent values remain in rows until there are connections to arrange', () => {
  const layout = createReportGraphLayout();
  layout.sync(
    Array.from({ length: 12 }, (_, id) => ({ id })),
    [],
  );
  const rows = new Set([...layout.points.values()].map(({ y }) => y));
  assert.ok(rows.size > 1 && rows.size <= 4);
  assert.equal(layout.step(), false);
  layout.move(0, 13, 27);
  assert.equal(layout.step(), false);
  assert.deepEqual([required(layout.points.get(0)).x, required(layout.points.get(0)).y], [13, 27]);
});

test('a connected pair keeps its own space above a grid of independent values', () => {
  const layout = createReportGraphLayout();
  const nodes = Array.from({ length: 20 }, (_, id) => ({ id }));
  layout.sync(nodes, [[0, 1]]);
  while (layout.step()) {
    /* Check the final arrangement too. */
  }
  const pair = nodes.slice(0, 2).map(({ id }) => required(layout.points.get(id)));
  const grid = nodes.slice(2).map(({ id }) => required(layout.points.get(id)));
  assert.ok(Math.max(...pair.map((point) => point.y)) < Math.min(...grid.map((point) => point.y)));
  assert.ok(new Set(grid.map((point) => point.y)).size <= 5);
});

test('the first frame of a compact report distributes its spokes evenly around the hub', () => {
  const layout = createReportGraphLayout();
  const nodes = Array.from({ length: 13 }, (_, id) => ({ id }));
  const hub = 9;
  const leaves = nodes.filter(({ id }) => id !== hub);
  layout.sync([{ id: hub }], []);
  layout.move(hub, 180, -65);
  layout.sync(
    nodes,
    leaves.map(({ id }) => [id, hub]),
  );
  const center = required(layout.points.get(hub));
  assert.deepEqual([center.x, center.y], [180, -65]);
  const angles = leaves
    .map(({ id }) => {
      const { x, y } = required(layout.points.get(id));
      return Math.atan2(y - center.y, x - center.x);
    })
    .sort((a, b) => a - b);
  const gaps = angles.map(
    (angle, i) => (angles[i + 1] ?? required(angles[0]) + 2 * Math.PI) - angle,
  );
  assert.ok(Math.max(...gaps) < Math.min(...gaps) * 1.05);
});

test('records joined by one shared link settle into separate groups', () => {
  const layout = createReportGraphLayout();
  const records = [
    [1, 3, 5, 7],
    [2, 4, 6, 8],
  ];
  const links = records.flatMap((record) =>
    record.flatMap((id, index) => record.slice(index + 1).map<Link>((other) => [id, other])),
  );
  links.push([1, 2]);
  layout.sync(
    Array.from({ length: 8 }, (_, index) => ({ id: index + 1 })),
    links,
  );
  while (layout.step()) {
    /* Let the report settle as it would on screen. */
  }

  for (const record of records) {
    for (const id of record.slice(1)) {
      const node = required(layout.points.get(id));
      const distance = (other: Point) => Math.hypot(node.x - other.x, node.y - other.y);
      const furthestInRecord = Math.max(
        ...record.map((other) => distance(required(layout.points.get(other)))),
      );
      const otherRecord = records.find((group) => group !== record);
      const closestUnrelated = Math.min(
        ...required(otherRecord)
          .slice(1)
          .map((other) => distance(required(layout.points.get(other)))),
      );
      assert.ok(
        furthestInRecord < closestUnrelated,
        `Unrelated values have merged with the group around ${id}`,
      );
    }
  }
});
