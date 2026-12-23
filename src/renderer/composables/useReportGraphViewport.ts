import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import { createReportGraphLayout } from '../utils/reportGraphLayout.ts';
import { rotateReportGraphPoint } from '../utils/reportGraphViewport.ts';
import type { useReportGraphNavigation } from './useReportGraphNavigation';
import type { Point } from '../utils/reportGraphGeometry.ts';
import { useReportGraphCamera } from './useReportGraphCamera.ts';
export { MIN_ZOOM } from '../utils/reportGraphViewport.ts';
export { MAX_ZOOM } from './useReportGraphCamera.ts';

interface Gesture {
  pointerId: number;
  nodeId: number | null;
  start: Point;
  camera: Point & { scale: number };
  orientation: { angle: number; spreadX: number };
  node: Point | null;
  moved: boolean;
}

export function useReportGraphViewport(
  { visibleNodes, scene }: Pick<ReturnType<typeof useReportGraphNavigation>, 'visibleNodes' | 'scene'>,
  closePreview: () => void,
  selectNode: (id: number | null) => void,
) {
  const fontFamily = shallowRef('system-ui, sans-serif');
  const revision = shallowRef(0);
  const dragging = shallowRef(false);
  const layout = createReportGraphLayout();
  let animation: number | undefined;
  let observer: ResizeObserver | undefined;
  let motionPreference: MediaQueryList | undefined;
  let gesture: Gesture | null = null;

  const hasLoops = computed(() => scene.value.edges.some(({ from, to }) => from === to));
  const controls = useReportGraphCamera(
    () => visibleNodes.value.map(({ id }) => layout.points.get(id)).filter(point => point !== undefined),
    () => hasLoops.value, closePreview,
  );
  const { viewport, size, camera, fittedScale, orientation, localPoint, toScreen } = controls;
  const projectedPoints = computed(() => {
    // Positions are mutable simulation state. This reactive revision publishes a whole frame.
    void revision.value;
    const { angle, spreadX } = orientation.value;
    return new Map(visibleNodes.value.map(({ id }) => {
      const position = layout.points.get(id);
      if (!position) throw new Error('Missing position for visible report node');
      const { x, y } = rotateReportGraphPoint(position, angle);
      return [id, { x: x * spreadX, y }];
    }));
  });
  function point(id: number) {
    const position = projectedPoints.value.get(id);
    if (!position) throw new Error('Missing position for visible report node');
    return position;
  }

  const screenPoints = computed(() => new Map([...projectedPoints.value].map(([id, position]) => [id, toScreen(position)])));

  function animateLayout() {
    animation = undefined;
    if (motionPreference?.matches) {
      if (gesture?.moved) return;
      while (layout.step(gesture?.nodeId)) { /* Resolve positions without intermediate frames. */ }
      revision.value++;
      controls.fitIfAutomatic();
    } else if (layout.step(gesture?.nodeId)) {
      revision.value++;
      requestLayout();
    } else controls.fitIfAutomatic();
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
    if (changed || loops !== previous[2]) controls.fitIfAutomatic();
  }, { immediate: true, flush: 'sync' });

  onMounted(() => {
    if (!viewport.value) return;
    fontFamily.value = getComputedStyle(viewport.value).fontFamily;
    motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
    observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      controls.resize(entry.contentRect);
    });
    observer.observe(viewport.value);
    requestLayout();
  });

  onBeforeUnmount(() => {
    observer?.disconnect();
    if (animation !== undefined) cancelAnimationFrame(animation);
  });

  function startGesture(event: PointerEvent, nodeId: number | null = null) {
    if (!viewport.value || event.button !== 0 || gesture) return;
    closePreview();
    const start = localPoint(event);
    const node = nodeId === null ? undefined : layout.points.get(nodeId);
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
    controls.beginDrag();
    if (gesture.node && gesture.nodeId !== null) {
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

  const keepFocusedNodeInView = (id: number) => controls.keepInView(point(id));
  const { navigate, resetView, zoom, onWheel, panWithKeyboard } = controls;

  return {
    viewport, size, camera, fittedScale, fontFamily, dragging, point, toScreen, screenPoints, localPoint,
    hasGesture: () => gesture !== null, navigate, resetView, zoom, onWheel, startGesture, moveGesture,
    finishGesture, keepFocusedNodeInView, panWithKeyboard,
  };
}
