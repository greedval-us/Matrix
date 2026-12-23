import { shallowRef } from 'vue';
import { fitReportGraphViewport, MIN_ZOOM } from '../utils/reportGraphViewport.ts';
import type { Point, Size } from '../utils/reportGraphGeometry.ts';

export const MAX_ZOOM = 3;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function useReportGraphCamera(getPoints: () => Point[], hasLoops: () => boolean, closePreview: () => void) {
  const viewport = shallowRef<SVGSVGElement | null>(null);
  const size = shallowRef({ width: 800, height: 420 });
  const camera = shallowRef({ x: 400, y: 210, scale: 1 });
  const fittedScale = shallowRef(1);
  const orientation = shallowRef({ angle: 0, spreadX: 1 });
  let autoFit = true;

  function toScreen({ x, y }: Point): Point {
    const view = camera.value;
    return { x: view.x + x * view.scale, y: view.y + y * view.scale };
  }

  function fitView(adaptive = false) {
    const { x, y, scale, angle, spreadX } = fitReportGraphViewport(getPoints(), size.value, {
      ...orientation.value,
      adaptive,
      hasLoops: hasLoops(),
    });
    orientation.value = { angle, spreadX };
    camera.value = { x, y, scale };
    fittedScale.value = scale;
  }

  function fitIfAutomatic() {
    if (autoFit) fitView(true);
  }

  function resize({ width, height }: Size) {
    if (width <= 0 || height <= 0) return;
    const current = size.value;
    size.value = { width, height };
    if (autoFit) fitView(true);
    else camera.value = {
      ...camera.value,
      x: camera.value.x + (width - current.width) / 2,
      y: camera.value.y + (height - current.height) / 2,
    };
  }

  function navigate(change?: () => void, adaptive = false) {
    autoFit = true;
    closePreview();
    change?.();
    fitView(adaptive);
  }

  function resetView() {
    navigate(undefined, true);
  }

  function zoom(factor: number, x = size.value.width / 2, y = size.value.height / 2) {
    autoFit = false;
    closePreview();
    const current = camera.value;
    const scale = clamp(current.scale * factor, MIN_ZOOM, MAX_ZOOM);
    const ratio = scale / current.scale;
    camera.value = { x: x - (x - current.x) * ratio, y: y - (y - current.y) * ratio, scale };
  }

  function localPoint(event: MouseEvent) {
    const rect = viewport.value?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function onWheel(event: WheelEvent) {
    const { x, y } = localPoint(event);
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    zoom(Math.exp(clamp(-delta * 0.0025, -0.5, 0.5)), x, y);
  }

  function keepInView(node: Point) {
    const { x, y, scale } = camera.value;
    const { width, height } = size.value;
    if (node.x * scale + x > 24 && node.x * scale + x < width - 24
      && node.y * scale + y > 24 && node.y * scale + y < height - 24) return;
    autoFit = false;
    camera.value = { x: width / 2 - node.x * scale, y: height / 2 - node.y * scale, scale };
  }

  function panWithKeyboard(event: KeyboardEvent) {
    const offsets: Record<string, [number, number]> = { ArrowLeft: [32, 0], ArrowRight: [-32, 0], ArrowUp: [0, 32], ArrowDown: [0, -32] };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    autoFit = false;
    closePreview();
    const current = camera.value;
    camera.value = { ...current, x: current.x + offset[0], y: current.y + offset[1] };
  }

  function beginDrag() { autoFit = false; }

  return {
    viewport, size, camera, orientation, fittedScale, resize, fitIfAutomatic, beginDrag,
    navigate, resetView, zoom, localPoint, toScreen, onWheel, keepInView, panWithKeyboard,
  };
}
