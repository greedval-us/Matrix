import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import { createReportGraphLayout } from '../utils/reportGraphLayout.js';
import { fitReportGraphViewport, rotateReportGraphPoint } from '../utils/reportGraphViewport.js';
import type { useReportGraphNavigation } from './useReportGraphNavigation';

type Point = { x: number; y: number };
interface Gesture {
  pointerId: number;
  nodeId: number | null;
  start: Point;
  camera: Point & { scale: number };
  orientation: { angle: number; spreadX: number };
  node: Point | null;
  moved: boolean;
}

export const MIN_ZOOM = 0.08;
export const MAX_ZOOM = 3;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function useReportGraphViewport(
  { visibleNodes, scene }: Pick<ReturnType<typeof useReportGraphNavigation>, 'visibleNodes' | 'scene'>,
  closePreview: () => void,
  selectNode: (id: number | null) => void,
) {
  const viewport = shallowRef<SVGSVGElement | null>(null);
  const size = shallowRef({ width: 800, height: 420 });
  const camera = shallowRef({ x: 400, y: 210, scale: 1 });
  const fittedScale = shallowRef(1);
  const fontFamily = shallowRef('system-ui, sans-serif');
  const orientation = shallowRef({ angle: 0, spreadX: 1 });
  const revision = shallowRef(0);
  const dragging = shallowRef(false);
  const layout = createReportGraphLayout();
  let animation: number | undefined;
  let observer: ResizeObserver | undefined;
  let motionPreference: MediaQueryList | undefined;
  let autoFit = true;
  let gesture: Gesture | null = null;

  const hasLoops = computed(() => scene.value.edges.some(({ from, to }) => from === to));
  const projectedPoints = computed(() => {
    // Positions are mutable simulation state. This reactive revision publishes a whole frame.
    void revision.value;
    const { angle, spreadX } = orientation.value;
    return new Map(visibleNodes.value.map(({ id }) => {
      const position = layout.points.get(id);
      const { x, y } = rotateReportGraphPoint(position, angle);
      return [id, { x: x * spreadX, y }];
    }));
  });
  function point(id: number) {
    const position = projectedPoints.value.get(id);
    if (!position) throw new Error('Missing position for visible report node');
    return position;
  }

  function toScreen({ x, y }: Point): Point {
    const view = camera.value;
    return { x: view.x + x * view.scale, y: view.y + y * view.scale };
  }

  const screenPoints = computed(() => new Map([...projectedPoints.value].map(([id, position]) => [id, toScreen(position)])));
  function fitView(adaptive = false) {
    const points = visibleNodes.value.map(({ id }) => layout.points.get(id)).filter(Boolean);
    const { x, y, scale, angle, spreadX } = fitReportGraphViewport(points, size.value, {
      ...orientation.value,
      adaptive,
      hasLoops: hasLoops.value,
    });
    orientation.value = { angle, spreadX };
    camera.value = { x, y, scale };
    fittedScale.value = scale;
  }

  function animateLayout() {
    animation = undefined;
    if (motionPreference?.matches) {
      if (gesture?.moved) return;
      while (layout.step(gesture?.nodeId)) { /* Resolve positions without intermediate frames. */ }
      revision.value++;
      if (autoFit) fitView(true);
    } else if (layout.step(gesture?.nodeId)) {
      revision.value++;
      requestLayout();
    } else if (autoFit) fitView(true);
  }

  function requestLayout() {
    if (motionPreference && animation === undefined) animation = requestAnimationFrame(animateLayout);
  }

  watch([visibleNodes, scene, hasLoops], ([nodes, { links }, loops], previous) => {
    const changed = layout.sync(nodes, links);
    if (changed) {
      revision.value++;
      requestLayout();
    }
    if (autoFit && (changed || loops !== previous[2])) fitView(true);
  }, { immediate: true, flush: 'sync' });

  onMounted(() => {
    if (!viewport.value) return;
    fontFamily.value = getComputedStyle(viewport.value).fontFamily;
    motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      if (width <= 0 || height <= 0) return;
      const current = size.value;
      size.value = { width, height };
      if (autoFit) fitView(true);
      else camera.value = {
        ...camera.value,
        x: camera.value.x + (width - current.width) / 2,
        y: camera.value.y + (height - current.height) / 2,
      };
    });
    observer.observe(viewport.value);
    requestLayout();
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    if (animation !== undefined) cancelAnimationFrame(animation);
  });

  function navigate(change: () => void, adaptive = false) {
    autoFit = true;
    closePreview();
    change();
    fitView(adaptive);
  }

  function resetView() {
    autoFit = true;
    closePreview();
    fitView(true);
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

  function startGesture(event: PointerEvent, nodeId: number | null = null) {
    if (!viewport.value || event.button !== 0 || gesture) return;
    closePreview();
    const start = localPoint(event);
    const node = layout.points.get(nodeId);
    gesture = {
      pointerId: event.pointerId, nodeId, start, camera: camera.value, orientation: orientation.value,
      node: node ? { x: node.x, y: node.y } : null, moved: false,
    };
    viewport.value.setPointerCapture(event.pointerId);
  }

  function moveGesture(event: PointerEvent) {
    if (gesture?.pointerId !== event.pointerId) return;
    const { x, y } = localPoint(event);
    const dx = x - gesture.start.x;
    const dy = y - gesture.start.y;
    if (!gesture.moved && Math.hypot(dx, dy) < 4) return;
    gesture.moved = true;
    dragging.value = true;
    autoFit = false;
    if (gesture.node) {
      const { scale } = gesture.camera;
      const { angle, spreadX } = gesture.orientation;
      const delta = rotateReportGraphPoint({ x: dx / scale / spreadX, y: dy / scale }, -angle);
      layout.move(gesture.nodeId, gesture.node.x + delta.x, gesture.node.y + delta.y);
      revision.value++;
      requestLayout();
    } else {
      const start = gesture.camera;
      camera.value = { ...start, x: start.x + dx, y: start.y + dy };
    }
  }

  function finishGesture(event: PointerEvent) {
    if (gesture?.pointerId !== event.pointerId) return;
    const { nodeId, moved } = gesture;
    gesture = null;
    dragging.value = false;
    if (event.type === 'pointerup' && !moved) selectNode(nodeId);
    if (moved) requestLayout();
  }

  function keepFocusedNodeInView(id: number) {
    const { x, y, scale } = camera.value;
    const node = point(id);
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

  return {
    viewport, size, camera, fittedScale, fontFamily, dragging, point, toScreen, screenPoints, localPoint,
    hasGesture: () => gesture !== null, navigate, resetView, zoom, onWheel, startGesture, moveGesture,
    finishGesture, keepFocusedNodeInView, panWithKeyboard,
  };
}
