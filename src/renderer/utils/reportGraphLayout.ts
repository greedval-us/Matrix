import type { Link, Point } from './reportGraphGeometry.ts';
import {
  connectedVertices,
  graphPairs,
  LINK_DISTANCE,
  type LayoutNode,
} from './reportGraphTopology.ts';

interface Particle extends Point {
  vx: number;
  vy: number;
  moved?: boolean;
}

export function createReportGraphLayout() {
  const points = new Map<number, Particle>();
  let active: Particle[] = [];
  let independent: Particle[] = [];
  let springs: [Particle, Particle][] = [];
  let pairs: ReturnType<typeof graphPairs<Particle>> = [];
  let topology = '';
  let heat = 0;

  function arrangeIndependent() {
    if (!independent.length) return;
    const columns = Math.ceil(Math.sqrt(independent.length));
    const xs = active.map((point) => point.x);
    const center = active.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    const top = active.length
      ? Math.max(...active.map((point) => point.y)) + LINK_DISTANCE * 0.72
      : 0;
    independent.forEach((point, index) => {
      if (point.moved) return;
      point.x = center + ((index % columns) - (columns - 1) / 2) * LINK_DISTANCE;
      point.y = top + Math.floor(index / columns) * LINK_DISTANCE * 0.64;
    });
  }

  function point(id: number) {
    const existing = points.get(id);
    if (!existing) throw new Error('Missing report graph point');
    return existing;
  }

  function ensurePoint(id: number, x: number, y: number) {
    const existing = points.get(id);
    if (existing) return existing;
    const created = { x, y, vx: 0, vy: 0 };
    points.set(id, created);
    return created;
  }

  function sync(nodes: LayoutNode[], links: Link[]) {
    const nextTopology = JSON.stringify([nodes.map(({ id }) => id), links]);
    if (nextTopology === topology) return false;
    const linkedIds = new Set(links.flat());
    const connected = nodes.filter(({ id }) => linkedIds.has(id));
    const vertices = connectedVertices(connected, links);
    // As results stream in, align new positions with the values already on screen.
    let offsetX = 0;
    let offsetY = 0;
    let known = 0;
    vertices.forEach(({ id, origin }) => {
      const existing = points.get(id);
      if (!existing) return;
      known++;
      offsetX += existing.x - origin.x;
      offsetY += existing.y - origin.y;
    });
    active = vertices.map(({ id, origin }) =>
      ensurePoint(id, origin.x + offsetX / (known || 1), origin.y + offsetY / (known || 1)),
    );
    independent = nodes
      .filter(({ id }) => !linkedIds.has(id))
      .map(({ id }) => ensurePoint(id, 0, 0));
    arrangeIndependent();
    springs = links.map(([from, to]) => [point(from), point(to)]);
    pairs = graphPairs(vertices, point);
    topology = nextTopology;
    heat = springs.length ? 1 : 0;
    return true;
  }

  function step(fixedId?: number | null) {
    if (heat < 0.025) return false;
    const fixed = fixedId == null ? undefined : points.get(fixedId);
    for (const { left, right, stepsApart } of pairs) {
      const dx = right.x - left.x || 0.01;
      const dy = right.y - left.y;
      const distance = Math.hypot(dx, dy);
      const repulsion = 25_000 / (distance * distance + 100);
      const collision = Math.max(0, 110 - distance) * 0.26;
      const separation =
        stepsApart > 1
          ? (Math.max(0, LINK_DISTANCE * stepsApart - distance) * 0.08) / stepsApart
          : 0;
      const force = (repulsion + collision + separation) / distance;
      left.vx -= dx * force;
      left.vy -= dy * force;
      right.vx += dx * force;
      right.vy += dy * force;
    }
    for (const [left, right] of springs) {
      const dx = right.x - left.x;
      const dy = right.y - left.y;
      const distance = Math.hypot(dx, dy) || 1;
      const force = ((distance - LINK_DISTANCE) * 0.032) / distance;
      left.vx += dx * force;
      left.vy += dy * force;
      right.vx -= dx * force;
      right.vy -= dy * force;
    }
    for (const point of active) {
      if (point === fixed) {
        point.vx = 0;
        point.vy = 0;
        continue;
      }
      point.vx = (point.vx - point.x * 0.003) * 0.73;
      point.vy = (point.vy - point.y * 0.003) * 0.73;
      const speedLimit = Math.max(1, Math.hypot(point.vx, point.vy) / 30);
      point.vx /= speedLimit;
      point.vy /= speedLimit;
      point.x += point.vx * heat;
      point.y += point.vy * heat;
    }
    arrangeIndependent();
    heat *= 0.95;
    return true;
  }

  function move(id: number, x: number, y: number) {
    Object.assign(point(id), { x, y, vx: 0, vy: 0, moved: true });
    if (springs.length) heat = Math.max(0.4, heat);
  }

  return { points, sync, step, move };
}

export function reportGraphEdgeShape(from: Point, to: Point) {
  if (from === to) {
    const { x, y } = from;
    return {
      path: `M ${x - 6} ${y - 6} C ${x - 22} ${y - 57} ${x + 22} ${y - 57} ${x + 6} ${y - 6}`,
      x,
      y: y - 46,
    };
  }
  return {
    path: `M ${from.x} ${from.y} L ${to.x} ${to.y}`,
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2,
  };
}
