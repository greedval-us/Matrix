import type { Point, Size, Offset } from './reportGraphGeometry.ts';

const VIEWPORT_PADDING = 4;
const LABEL_SPACING = 4;
const CELL_SIZE = 64;

type Bounds = ReturnType<typeof rectangle>;

function rectangle(x: number, y: number, width: number, height: number) {
  return { left: x - width / 2, right: x + width / 2, top: y - height / 2, bottom: y + height / 2 };
}

export function edgeCaptionOffsets(start: Point, end: Point, bent = false): Offset[] {
  if (start === end) return [[0, 0]];
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (!bent)
    return [0, -0.12, 0.12, -0.23, 0.23, -0.33, 0.33, -0.4, 0.4].map((t) => [dx * t, dy * t]);
  const length = Math.hypot(dx, dy);
  if (length < 1) return [];
  const bends: Offset[] = [];
  for (const distance of [18, -18, 32, -32, 48, -48]) {
    for (const t of [0, -0.18, 0.18]) {
      bends.push([dx * t - (dy / length) * distance, dy * t + (dx / length) * distance]);
    }
  }
  return bends;
}

export function routeReportGraphEdge(
  { start, end, path }: { start: Point; end: Point; path: string },
  position?: Point,
) {
  if (!position || start === end) return path;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1) return path;
  const t = ((position.x - start.x) * dx + (position.y - start.y) * dy) / lengthSquared;
  const offsetX = position.x - (start.x + t * dx);
  const offsetY = position.y - (start.y + t * dy);
  if (t <= 0 || t >= 1 || Math.hypot(offsetX, offsetY) < 0.5) return path;
  // Choose the quadratic control point so that the curve passes through this caption at t.
  const weight = 2 * t * (1 - t);
  const cx = start.x + dx / 2 + offsetX / weight;
  const cy = start.y + dy / 2 + offsetY / weight;
  return `M ${start.x} ${start.y} Q ${cx} ${cy} ${end.x} ${end.y}`;
}

export type Box = Point & Size;
export type Caption = { text: string; width: number };
type LabelId = number | string;
type LabelItem = Box & { id: LabelId; offsets: Offset[]; caption?: Caption; group?: string | null };
type LabelPosition = Point & { caption?: Caption };

export function placeReportGraphLabels(
  items: LabelItem[],
  { width, height }: Size,
  obstacles: Box[] = [],
) {
  const positions = new Map<LabelId, LabelPosition>();
  if (!items.length || width <= VIEWPORT_PADDING * 2 || height <= VIEWPORT_PADDING * 2)
    return positions;

  const columns = Math.ceil(width / CELL_SIZE);
  const rows = Math.ceil(height / CELL_SIZE);
  const occupied: Bounds[][] = [];
  const placedGroups = new Set<string>();

  function visitCells(bounds: Bounds, visit: (index: number) => boolean | void) {
    const firstColumn = Math.max(0, Math.floor(bounds.left / CELL_SIZE));
    const lastColumn = Math.min(columns - 1, Math.floor(bounds.right / CELL_SIZE));
    const firstRow = Math.max(0, Math.floor(bounds.top / CELL_SIZE));
    const lastRow = Math.min(rows - 1, Math.floor(bounds.bottom / CELL_SIZE));
    for (let row = firstRow; row <= lastRow; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        if (visit(row * columns + column)) return true;
      }
    }
    return false;
  }

  function occupy(bounds: Bounds) {
    visitCells(bounds, (index) => {
      (occupied[index] ??= []).push(bounds);
    });
  }

  function isBlocked({ left, right, top, bottom }: Bounds) {
    const padded = {
      left: left - LABEL_SPACING,
      right: right + LABEL_SPACING,
      top: top - LABEL_SPACING,
      bottom: bottom + LABEL_SPACING,
    };
    return visitCells(padded, (index) =>
      occupied[index]?.some(
        (other) =>
          padded.left < other.right &&
          padded.right > other.left &&
          padded.top < other.bottom &&
          padded.bottom > other.top,
      ),
    );
  }

  for (const obstacle of obstacles)
    occupy(rectangle(obstacle.x, obstacle.y, obstacle.width, obstacle.height));
  for (const item of items) {
    if (positions.has(item.id) || (item.group && placedGroups.has(item.group))) continue;
    for (const [dx, dy] of item.offsets) {
      const x = item.x + dx;
      const y = item.y + dy;
      const bounds = rectangle(x, y, item.width, item.height);
      if (
        bounds.left < VIEWPORT_PADDING ||
        bounds.right > width - VIEWPORT_PADDING ||
        bounds.top < VIEWPORT_PADDING ||
        bounds.bottom > height - VIEWPORT_PADDING ||
        isBlocked(bounds)
      )
        continue;
      occupy(bounds);
      positions.set(item.id, item.caption ? { x, y, caption: item.caption } : { x, y });
      if (item.group) placedGroups.add(item.group);
      break;
    }
  }
  return positions;
}
