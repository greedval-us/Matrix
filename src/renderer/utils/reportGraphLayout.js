const LINK_DISTANCE = 240;

function getNeighbors(nodes, links) {
  const indices = new Map(nodes.map(({ id }, index) => [id, index]));
  const neighbors = nodes.map(() => []);
  for (const [from, to] of links) {
    const left = indices.get(from);
    const right = indices.get(to);
    neighbors[left].push(right);
    neighbors[right].push(left);
  }
  return neighbors;
}

function graphDistances(neighbors) {
  // Only the local neighborhood matters at this scale. Disconnected and distant
  // values both need room outside the cluster around a directly linked record.
  return neighbors.map((_, start) => {
    const hops = new Uint8Array(neighbors.length).fill(4);
    hops[start] = 0;
    const queue = [start];
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head];
      const next = hops[current] + 1;
      for (const neighbor of neighbors[current]) {
        if (next >= hops[neighbor]) continue;
        hops[neighbor] = next;
        if (next < 3) queue.push(neighbor);
      }
    }
    return hops;
  });
}

function initialPositions(neighbors) {
  const count = neighbors.length;
  // A large multi-value record is a star. Give its hub the center and each
  // neighbor its own spoke. For connected records, keep members together
  // around the perimeter before the spring simulation settles their positions.
  const hub = count > 2 && neighbors.filter(group => group.length === 1).length === count - 1
    ? neighbors.findIndex(group => group.length === count - 1) : -1;
  const positions = new Array(count);
  const radius = hub < 0 ? LINK_DISTANCE * Math.sqrt(count) / 2 : LINK_DISTANCE;
  let next = 0;
  function visit(index) {
    if (positions[index]) return;
    const angle = next++ * 2 * Math.PI / (hub < 0 ? count : count - 1);
    positions[index] = { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
    const linked = neighbors[index];
    linked.sort((a, b) => neighbors[a].length - neighbors[b].length);
    for (const other of linked) visit(other);
  }
  if (hub >= 0) positions[hub] = { x: 0, y: 0 };
  for (let index = 0; index < count; index++) visit(index);
  return positions;
}

export function createReportGraphLayout() {
  const points = new Map();
  let active = [];
  let independent = [];
  let springs = [];
  let hops = [];
  let topology = '';
  let heat = 0;

  function arrangeIndependent() {
    if (!independent.length) return;
    const columns = Math.ceil(Math.sqrt(independent.length));
    const xs = active.map(point => point.x);
    const center = active.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;
    const top = active.length ? Math.max(...active.map(point => point.y)) + LINK_DISTANCE * 0.72 : 0;
    independent.forEach((point, index) => {
      if (point.moved) return;
      point.x = center + (index % columns - (columns - 1) / 2) * LINK_DISTANCE;
      point.y = top + Math.floor(index / columns) * LINK_DISTANCE * 0.64;
    });
  }

  function sync(nodes, links) {
    const nextTopology = JSON.stringify([nodes.map(({ id }) => id), links]);
    if (nextTopology === topology) return false;
    topology = nextTopology;
    const linkedIds = new Set(links.flat());
    const connected = nodes.filter(({ id }) => linkedIds.has(id));
    const neighbors = getNeighbors(connected, links);
    hops = links.length ? graphDistances(neighbors) : [];
    const initial = initialPositions(neighbors);
    // As results stream in, align new positions with the values already on screen.
    let offsetX = 0;
    let offsetY = 0;
    let known = 0;
    connected.forEach(({ id }, index) => {
      const existing = points.get(id);
      if (!existing) return;
      known++;
      offsetX += existing.x - initial[index].x;
      offsetY += existing.y - initial[index].y;
    });
    active = connected.map(({ id }, index) => {
      if (!points.has(id)) {
        points.set(id, {
          x: initial[index].x + offsetX / (known || 1),
          y: initial[index].y + offsetY / (known || 1),
          vx: 0, vy: 0,
        });
      }
      return points.get(id);
    });
    independent = nodes.filter(({ id }) => !linkedIds.has(id)).map(({ id }) => {
      if (!points.has(id)) points.set(id, { x: 0, y: 0, vx: 0, vy: 0 });
      return points.get(id);
    });
    arrangeIndependent();
    springs = links.map(([from, to]) => [points.get(from), points.get(to)]);
    heat = springs.length ? 1 : 0;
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
        const repulsion = 25_000 / (distance * distance + 100);
        const collision = Math.max(0, 110 - distance) * 0.26;
        const stepsApart = hops[index][other];
        const separation = stepsApart > 1
          ? Math.max(0, LINK_DISTANCE * stepsApart - distance) * 0.08 / stepsApart : 0;
        const force = (repulsion + collision + separation) / distance;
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
      const force = (distance - LINK_DISTANCE) * 0.032 / distance;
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

  function move(id, x, y) {
    Object.assign(points.get(id), { x, y, vx: 0, vy: 0, moved: true });
    if (springs.length) heat = Math.max(0.4, heat);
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
