import assert from 'node:assert/strict';
import test from 'node:test';
import { useReportGraphCamera, MAX_ZOOM } from '../../../src/renderer/composables/useReportGraphCamera.ts';
import { MIN_ZOOM } from '../../../src/renderer/utils/reportGraphViewport.ts';

test('manual zoom preserves the anchor and resizes around the viewport center until reset', () => {
  const camera = useReportGraphCamera(() => [{ x: 0, y: 0 }], () => false, () => {});
  const anchor = { x: 12, y: -40 };
  const screen = camera.toScreen(anchor);
  camera.zoom(2, screen.x, screen.y);
  assert.deepEqual(camera.toScreen(anchor), screen);
  camera.resize({ width: 900, height: 380 });
  assert.deepEqual(camera.toScreen(anchor), { x: screen.x + 50, y: screen.y - 20 });
  camera.fitIfAutomatic();
  assert.equal(camera.camera.value.scale, 2);
  camera.zoom(100);
  assert.equal(camera.camera.value.scale, MAX_ZOOM);
  camera.zoom(0.001);
  assert.equal(camera.camera.value.scale, MIN_ZOOM);
  camera.resetView();
  assert.equal(camera.camera.value.scale, camera.fittedScale.value);
  camera.resize({ width: 0, height: 0 });
  assert.deepEqual(camera.size.value, { width: 900, height: 380 });
});
