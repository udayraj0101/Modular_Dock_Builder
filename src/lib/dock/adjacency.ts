import { occupiedCellKeys, rectangleCells } from "./occupancy";
import { CubeKey, Design, Edge, ExposedEdges, fromKey, toKey } from "./types";

const NEIGHBOURS: Record<Edge, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
};

const ALL_EDGES: Edge[] = ["N", "E", "S", "W"];

// "Cube set" used to just mean design.cubes. Now that rectangles also occupy
// grid cells, adjacency / exposed-edge / center-pin / connectivity queries
// all need to see those cells too. Kept the same name so no caller has to
// change — the semantics are "every occupied grid cell."
export function getCubeSet(design: Design): Set<CubeKey> {
  return occupiedCellKeys(design);
}

// Iterate every occupied cell (cubes + rectangle cells), yielding each as
// (key, x, y). Replaces the older `for (const key of design.cubes)` pattern.
function forEachOccupied(
  design: Design,
  fn: (key: CubeKey, x: number, y: number) => void,
) {
  for (const key of design.cubes) {
    const { x, y } = fromKey(key);
    fn(key, x, y);
  }
  for (const r of design.rectangles) {
    for (const key of rectangleCells(r)) {
      const { x, y } = fromKey(key);
      fn(key, x, y);
    }
  }
}

export function getNeighbours(
  design: Design,
  x: number,
  y: number,
): Partial<Record<Edge, CubeKey>> {
  const occupied = getCubeSet(design);
  const out: Partial<Record<Edge, CubeKey>> = {};
  for (const edge of ALL_EDGES) {
    const { dx, dy } = NEIGHBOURS[edge];
    const key = toKey(x + dx, y + dy);
    if (occupied.has(key)) out[edge] = key;
  }
  return out;
}

export type AdjacencyMap = Record<CubeKey, Partial<Record<Edge, CubeKey>>>;

export function getAdjacencyMap(design: Design): AdjacencyMap {
  const occupied = getCubeSet(design);
  const map: AdjacencyMap = {};
  forEachOccupied(design, (key, x, y) => {
    const neighbours: Partial<Record<Edge, CubeKey>> = {};
    for (const edge of ALL_EDGES) {
      const { dx, dy } = NEIGHBOURS[edge];
      const nKey = toKey(x + dx, y + dy);
      if (occupied.has(nKey)) neighbours[edge] = nKey;
    }
    map[key] = neighbours;
  });
  return map;
}

export function getExposedEdges(design: Design): ExposedEdges {
  const occupied = getCubeSet(design);
  const map: ExposedEdges = {};
  forEachOccupied(design, (key, x, y) => {
    const exposed: Edge[] = [];
    for (const edge of ALL_EDGES) {
      const { dx, dy } = NEIGHBOURS[edge];
      if (!occupied.has(toKey(x + dx, y + dy))) exposed.push(edge);
    }
    map[key] = exposed;
  });
  return map;
}

export function countExposedEdges(design: Design): number {
  const exposed = getExposedEdges(design);
  let total = 0;
  for (const key in exposed) total += exposed[key as CubeKey].length;
  return total;
}

// Each cell is tagged with its piece id — cubes get their key, rectangles
// get their shared rectangle id. Two adjacent cells with DIFFERENT ids are
// a physical join (needs a bolt); two adjacent cells with the SAME id are
// internal to a multi-cell piece (no bolt).
function pieceIdByCell(design: Design): Map<CubeKey, string> {
  const map = new Map<CubeKey, string>();
  for (const key of design.cubes) map.set(key, `C:${key}`);
  for (const r of design.rectangles) {
    for (const k of rectangleCells(r)) map.set(k, r.id);
  }
  return map;
}

export function countInternalConnections(design: Design): number {
  const pieceId = pieceIdByCell(design);
  let count = 0;
  for (const [key, id] of pieceId) {
    const { x, y } = fromKey(key);
    const east = pieceId.get(toKey(x + 1, y));
    const south = pieceId.get(toKey(x, y + 1));
    if (east && east !== id) count++;
    if (south && south !== id) count++;
  }
  return count;
}

/**
 * Grid corner points where four lug-bearing corners from different pieces
 * meet. A center pin is placed at each of these locations on the physical
 * dock. A cube contributes a lug at each of its 4 corners; a rectangle
 * contributes lugs only at its 4 OUTER corners (midline grid-points are
 * interior to the rectangle, not lug positions).
 */
export function getFourWayIntersections(
  design: Design,
): Array<{ gx: number; gy: number }> {
  const lugCount = new Map<string, number>();
  const bump = (x: number, y: number) => {
    const k = `${x},${y}`;
    lugCount.set(k, (lugCount.get(k) ?? 0) + 1);
  };

  for (const key of design.cubes) {
    const { x, y } = fromKey(key);
    bump(x, y);
    bump(x + 1, y);
    bump(x, y + 1);
    bump(x + 1, y + 1);
  }
  for (const r of design.rectangles) {
    const w = r.orientation === "horizontal" ? 2 : 1;
    const h = r.orientation === "horizontal" ? 1 : 2;
    bump(r.x, r.y);
    bump(r.x + w, r.y);
    bump(r.x, r.y + h);
    bump(r.x + w, r.y + h);
  }

  const out: Array<{ gx: number; gy: number }> = [];
  for (const [k, count] of lugCount) {
    if (count >= 4) {
      const [gx, gy] = k.split(",").map(Number);
      out.push({ gx, gy });
    }
  }
  return out;
}

export function countFourWayIntersections(design: Design): number {
  return getFourWayIntersections(design).length;
}
