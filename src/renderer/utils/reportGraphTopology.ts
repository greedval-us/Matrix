import type { Link, Point } from './reportGraphGeometry.ts';

export const LINK_DISTANCE = 240;
export type LayoutNode = { id: number };

interface Vertex {
  id: number;
  neighbors: Vertex[];
  origin: Point;
}

export function connectedVertices(nodes: LayoutNode[], links: Link[]) {
  const vertices: Vertex[] = nodes.map(({ id }) => ({
    id,
    neighbors: [],
    origin: { x: 0, y: 0 },
  }));
  const byId = new Map(vertices.map((vertex) => [vertex.id, vertex]));
  for (const [from, to] of links) {
    const left = byId.get(from);
    const right = byId.get(to);
    if (!left || !right) throw new Error('Missing report graph edge endpoint');
    left.neighbors.push(right);
    right.neighbors.push(left);
  }
  assignOrigins(vertices);
  return vertices;
}

function assignOrigins(vertices: Vertex[]) {
  const count = vertices.length;
  // A large multi-value record is a star. Place the hub first so every leaf
  // gets its own spoke. Visit smaller branches first in the general case.
  const star =
    count > 2 && vertices.filter((vertex) => vertex.neighbors.length === 1).length === count - 1;
  const hub = star ? vertices.find((vertex) => vertex.neighbors.length === count - 1) : undefined;
  const placed = new Set<Vertex>();
  if (hub) placed.add(hub);
  const radius = hub ? LINK_DISTANCE : (LINK_DISTANCE * Math.sqrt(count)) / 2;
  let next = 0;
  function visit(vertex: Vertex) {
    if (placed.has(vertex)) return;
    placed.add(vertex);
    const angle = (next++ * 2 * Math.PI) / (hub ? count - 1 : count);
    vertex.origin = { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
    vertex.neighbors.sort((a, b) => a.neighbors.length - b.neighbors.length);
    for (const other of vertex.neighbors) visit(other);
  }
  vertices.forEach(visit);
}

function localDistances(start: Vertex) {
  // Disconnected values and nodes beyond three hops share the same separation.
  const distances = new Map<Vertex, number>([[start, 0]]);
  const queue = [{ vertex: start, depth: 0 }];
  for (const { vertex, depth } of queue) {
    for (const neighbor of vertex.neighbors) {
      if (distances.has(neighbor)) continue;
      distances.set(neighbor, depth + 1);
      if (depth < 2) queue.push({ vertex: neighbor, depth: depth + 1 });
    }
  }
  return distances;
}

export function graphPairs<T>(vertices: Vertex[], point: (id: number) => T) {
  const pairs: { left: T; right: T; stepsApart: number }[] = [];
  for (const [index, vertex] of vertices.entries()) {
    const distances = localDistances(vertex);
    const left = point(vertex.id);
    for (const other of vertices.slice(index + 1)) {
      pairs.push({ left, right: point(other.id), stepsApart: distances.get(other) ?? 4 });
    }
  }
  return pairs;
}
