import type { Point, Size } from './reportGraphGeometry.ts';

const RADIANS = Math.PI / 180;
export const MIN_ZOOM = 0.08;
const MAX_SCALE = 1.55;
const MAX_HORIZONTAL_SPREAD = 1.85;
const ROTATION_GAIN = 1.12;

export function rotateReportGraphPoint({ x, y }: Point, angle: number) {
  const cosine = Math.cos(angle * RADIANS);
  const sine = Math.sin(angle * RADIANS);
  return { x: x * cosine - y * sine, y: x * sine + y * cosine };
}

function principalAxis(points: Point[]) {
  let meanX = 0;
  let meanY = 0;
  for (const { x, y } of points) {
    meanX += x / points.length;
    meanY += y / points.length;
  }
  let varianceX = 0;
  let varianceY = 0;
  let covariance = 0;
  for (const { x, y } of points) {
    const dx = x - meanX;
    const dy = y - meanY;
    varianceX += dx * dx;
    varianceY += dy * dy;
    covariance += dx * dy;
  }
  return Math.atan2(2 * covariance, varianceX - varianceY) / (2 * RADIANS);
}

interface FitOptions {
  hasLoops: boolean;
  fixedLabels: boolean;
  spreadX: number;
}

function fitAtAngle(
  points: Point[],
  width: number,
  height: number,
  angle: number,
  { hasLoops, fixedLabels, spreadX }: FitOptions,
) {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (const point of points) {
    const { x, y } = rotateReportGraphPoint(point, angle);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  // Labels can face inward at the sides. Loops stay upright on screen, with
  // their 23px badge centered up to 46px above the node at every zoom.
  const horizontalPadding = fixedLabels ? Math.min(hasLoops ? 40 : 32, width * 0.2) : 0;
  const topPadding = fixedLabels ? Math.min(hasLoops ? 64 : 24, height * 0.45) : 0;
  const bottomPadding = fixedLabels ? Math.min(52, height * 0.18) : 0;
  const availableWidth = width - 2 * horizontalPadding;
  const availableHeight = height - topPadding - bottomPadding;
  const spanX = (right - left) * spreadX + (fixedLabels ? 0 : 210);
  const spanY = bottom - top + (fixedLabels ? 0 : hasLoops ? 192 : 150);
  const idealScale = Math.min(availableWidth / spanX, availableHeight / spanY);
  const scale = Math.max(MIN_ZOOM, Math.min(MAX_SCALE, idealScale));
  return {
    camera: {
      x: width / 2 - ((left + right) * scale * spreadX) / 2,
      y: (height + topPadding - bottomPadding) / 2 - ((top + bottom) * scale) / 2,
      scale,
      angle,
      spreadX,
    },
    widthRatio: spanX > 0 ? availableWidth / (spanX * scale) : 1,
  };
}

export function fitReportGraphViewport(
  points: Point[],
  bounds: Size,
  { angle = 0, spreadX = 1, adaptive = false, hasLoops = false, fixedLabels = true } = {},
) {
  const width = Number.isFinite(bounds.width) ? Math.max(0, bounds.width) : 0;
  const height = Number.isFinite(bounds.height) ? Math.max(0, bounds.height) : 0;
  const usablePoints = points.filter(
    (point) => Number.isFinite(point?.x) && Number.isFinite(point?.y),
  );
  const currentAngle = Number.isFinite(angle) ? angle : 0;
  const currentSpread =
    !adaptive && Number.isFinite(spreadX)
      ? Math.max(1, Math.min(MAX_HORIZONTAL_SPREAD, spreadX))
      : 1;
  if (!usablePoints.length || !width || !height) {
    return { x: width / 2, y: height / 2, scale: 1, angle: currentAngle, spreadX: currentSpread };
  }

  const current = fitAtAngle(usablePoints, width, height, currentAngle, {
    hasLoops,
    fixedLabels,
    spreadX: currentSpread,
  });
  if (!adaptive || usablePoints.length < 2) return current.camera;

  const desiredAxis = width >= height ? 0 : 90;
  let best = current;
  for (const candidate of [0, 90, desiredAxis - principalAxis(usablePoints)]) {
    // Pick the closest equivalent facing to avoid unnecessary 180° turns.
    const candidateAngle = candidate + 180 * Math.round((currentAngle - candidate) / 180);
    if (Math.abs(candidateAngle - currentAngle) < 0.1) continue;
    const fit = fitAtAngle(usablePoints, width, height, candidateAngle, {
      hasLoops,
      fixedLabels,
      spreadX: 1,
    });
    if (fit.camera.scale > best.camera.scale) best = fit;
  }
  const { camera, widthRatio } =
    best.camera.scale > current.camera.scale * ROTATION_GAIN ? best : current;
  if (width <= height || widthRatio <= 1) return camera;

  const fittedSpread = Math.min(MAX_HORIZONTAL_SPREAD, widthRatio);
  return { ...camera, x: width / 2 + (camera.x - width / 2) * fittedSpread, spreadX: fittedSpread };
}
