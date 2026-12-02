const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export function createReportGraphLayout() {
  const points = new Map();
  let active = [];
  let springs = [];
  let topology = '';
  let heat = 0;

  function sync(nodes, links) {
    const nextTopology = JSON.stringify([nodes.map(({ id }) => id), links]);
    if (nextTopology === topology) return false;
    topology = nextTopology;
    const neighbors = new Map();
    for (const [from, to] of links) {
      if (points.has(from)) neighbors.set(to, points.get(from));
      if (points.has(to)) neighbors.set(from, points.get(to));
    }
    active = nodes.map(({ id }, index) => {
      if (!points.has(id)) {
        const angle = index * GOLDEN_ANGLE;
        const neighbor = neighbors.get(id);
        const radius = neighbor ? 94 : index ? 60 * Math.sqrt(index) : 0;
        points.set(id, {
          x: (neighbor?.x || 0) + Math.cos(angle) * radius,
          y: (neighbor?.y || 0) + Math.sin(angle) * radius,
          vx: 0, vy: 0,
        });
      }
      return points.get(id);
    });
    springs = links.map(([from, to]) => [points.get(from), points.get(to)]);
    heat = active.length > 1 ? 1 : 0;
    return true;
  }

  function step(fixedId) {
    if (heat < 0.025) return false;
    const fixed = points.get(fixedId);
    for (let index = 0; index < active.length; index++) {
      const left = active[index];
      for (let other = index + 1; other < active.length; other++) {
        const right = active[other];
        const dx = right.x - left.x || 0.01;
        const dy = right.y - left.y;
        const distance = Math.hypot(dx, dy);
        const strength = 13000 / (distance * distance + 100) + Math.max(0, 50 - distance) * 0.18;
        const force = strength / distance;
        left.vx -= dx * force;
        left.vy -= dy * force;
        right.vx += dx * force;
        right.vy += dy * force;
      }
    }
    for (const [left, right] of springs) {
      const dx = right.x - left.x;
      const dy = right.y - left.y;
      const distance = Math.hypot(dx, dy) || 1;
      const force = (distance - 168) * 0.032 / distance;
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
    heat *= 0.95;
    return true;
  }

  function move(id, x, y) {
    Object.assign(points.get(id), { x, y, vx: 0, vy: 0 });
    if (active.length > 1) heat = Math.max(0.4, heat);
  }

  return { points, sync, step, move };
}

export function reportGraphEdgeShape(from, to) {
  if (from === to) {
    const { x, y } = from;
    return {
      path: `M ${x - 6} ${y - 6} C ${x - 22} ${y - 57} ${x + 22} ${y - 57} ${x + 6} ${y - 6}`,
      x, y: y - 46,
    };
  }
  return {
    path: `M ${from.x} ${from.y} L ${to.x} ${to.y}`,
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2,
  };
}
