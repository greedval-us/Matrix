import { required } from './RendererFixtures.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  fitReportGraphViewport,
  rotateReportGraphPoint,
} from '../../../src/renderer/utils/reportGraphViewport.ts';

function project(
  point: { x: number; y: number },
  viewport: ReturnType<typeof fitReportGraphViewport>,
) {
  const rotated = rotateReportGraphPoint(point, viewport.angle);
  return {
    x: viewport.x + rotated.x * viewport.scale * viewport.spreadX,
    y: viewport.y + rotated.y * viewport.scale,
  };
}

test('a tall dense graph rotates to use a wide surface at a larger scale', () => {
  const points = Array.from({ length: 72 }, (_, index) => ({
    x: (index % 6) * 16 - 40,
    y: Math.floor(index / 6) * 56 - 308,
  }));
  const bounds = { width: 1120, height: 420 };
  const fixed = fitReportGraphViewport(points, bounds);
  const adaptive = fitReportGraphViewport(points, bounds, { adaptive: true });
  const screen = points.map((point) => project(point, adaptive));

  assert.equal(fixed.angle, 0);
  assert.ok(adaptive.scale > fixed.scale * 1.5);
  const spanX = Math.max(...screen.map(({ x }) => x)) - Math.min(...screen.map(({ x }) => x));
  const spanY = Math.max(...screen.map(({ y }) => y)) - Math.min(...screen.map(({ y }) => y));
  assert.ok(spanX > spanY * 3, 'the long axis follows the screen width');
  assert.ok(
    screen.every(({ x, y }) => x >= 0 && x <= bounds.width && y >= 0 && y <= bounds.height),
  );
});

test('a small improvement leaves the current orientation stable', () => {
  const points = [
    { x: -200, y: -110 },
    { x: 200, y: -110 },
    { x: 200, y: 110 },
    { x: -200, y: 110 },
  ];
  const bounds = { width: 960, height: 400 };
  const angle = 3;
  const fixed = fitReportGraphViewport(points, bounds, { angle });
  const straight = fitReportGraphViewport(points, bounds);
  assert.ok(
    straight.scale > fixed.scale,
    'straightening this fixture could provide a little more space',
  );
  const adaptive = fitReportGraphViewport(points, bounds, { angle, adaptive: true });
  assert.equal(adaptive.angle, fixed.angle);
  assert.equal(adaptive.scale, fixed.scale);
});

test('a nearly round cluster uses extra width without shrinking or losing its center', () => {
  const points = [
    { x: 80, y: -150 },
    { x: 380, y: -150 },
    { x: 380, y: 150 },
    { x: 80, y: 150 },
  ];
  const bounds = { width: 1280, height: 420 };
  const fixed = fitReportGraphViewport(points, bounds);
  const adaptive = fitReportGraphViewport(points, bounds, { adaptive: true });

  assert.equal(adaptive.angle, fixed.angle);
  assert.equal(adaptive.scale, fixed.scale);
  assert.ok(adaptive.spreadX > 1.6 && adaptive.spreadX <= 1.85);
  const screen = points.map((point) => project(point, adaptive));
  const left = Math.min(...screen.map(({ x }) => x));
  const right = Math.max(...screen.map(({ x }) => x));
  assert.ok(right - left > 600);
  assert.ok(Math.abs((left + right) / 2 - bounds.width / 2) < 1e-9);
  assert.ok(left >= 0 && right <= bounds.width);

  const narrower = fitReportGraphViewport(
    points,
    { width: 550, height: 420 },
    { spreadX: adaptive.spreadX },
  );
  assert.equal(narrower.spreadX, adaptive.spreadX);
  assert.ok(narrower.scale < adaptive.scale);
});

test('a rotated view fits upright loops and inverts drag coordinates', () => {
  const points = [
    { x: 0, y: -150 },
    { x: 0, y: 150 },
  ];
  const bounds = { width: 500, height: 800 };
  const angle = 90;
  const fit = fitReportGraphViewport(points, bounds, { angle, hasLoops: true });
  assert.equal(fit.angle, angle);
  assert.ok(fit.scale < fitReportGraphViewport(points, bounds, { angle }).scale);
  for (const point of points) {
    const anchor = project(point, fit);
    const tip = { x: anchor.x, y: anchor.y - 46 };
    assert.ok(tip.x >= 16 && tip.x <= bounds.width - 16);
    assert.ok(tip.y >= 16 && tip.y <= bounds.height - 16);
  }
  const anchor = { x: 18, y: -13 };
  const recovered = rotateReportGraphPoint(rotateReportGraphPoint(anchor, angle), -angle);
  assert.ok(Math.hypot(recovered.x - anchor.x, recovered.y - anchor.y) < 1e-9);
});

test('a fixed-height upright loop and its badge fit above a zoomed-out boundary node', () => {
  const points = [
    { x: -1800, y: 10 },
    { x: 1800, y: -10 },
  ];
  const bounds = { width: 530, height: 410 };
  const fit = fitReportGraphViewport(points, bounds, { angle: 90, hasLoops: true });
  const topNode = Math.min(...points.map((point) => project(point, fit).y));
  assert.ok(fit.scale < 0.2);
  assert.ok(
    topNode - 46 - 23 / 2 >= 4,
    'the entire badge retains a viewport gutter at small scales',
  );
});

test('fixed labels can turn inward on a narrow canvas and leave room to follow links', () => {
  const points = [
    { x: -300, y: 10 },
    { x: 300, y: 10 },
  ];
  const bounds = { width: 530, height: 410 };
  const fit = fitReportGraphViewport(points, bounds);
  const span = project(required(points[1]), fit).x - project(required(points[0]), fit).x;
  assert.ok(span >= bounds.width * 0.8);
  assert.ok(
    project(required(points[0]), fit).x >= 18,
    'the node and its focus ring remain inside the canvas',
  );
});

test('a sparse view reserves world-space padding for labels that scale with the graph', () => {
  const bounds = { width: 660, height: 520 };
  const points = [
    { x: -160, y: -60 },
    { x: 160, y: 60 },
  ];
  const fit = fitReportGraphViewport(points, bounds, { fixedLabels: false });
  assert.equal(fit.scale, 660 / 530);
  assert.deepEqual(
    { x: fit.x, y: fit.y, angle: fit.angle, spreadX: fit.spreadX },
    { x: 330, y: 260, angle: 0, spreadX: 1 },
  );
});

test('empty and coincident graphs retain a finite camera', () => {
  const bounds = { width: 600, height: 300 };
  const options = { angle: 31, adaptive: true };
  assert.deepEqual(fitReportGraphViewport([], bounds, options), {
    x: 300,
    y: 150,
    scale: 1,
    angle: 31,
    spreadX: 1,
  });
  const point = { x: -15, y: 75 };
  const fit = fitReportGraphViewport([point, point], bounds, options);
  assert.equal(fit.angle, 31);
  assert.ok([fit.x, fit.y, fit.scale].every(Number.isFinite));
  assert.ok(fit.scale >= 0.08 && fit.scale <= 1.55);
});
