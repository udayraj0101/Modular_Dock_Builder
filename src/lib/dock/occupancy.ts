import type { CubeKey, Design, Rectangle } from "./types";
import { toKey } from "./types";

// The two cells a rectangle occupies — pure helper with no dependencies
// outside types. Kept here (rather than rectangles.ts) so adjacency.ts and
// other leaf modules can call it without pulling in the mutation/fender
// machinery that rectangles.ts depends on.
export function rectangleCells(r: Rectangle): CubeKey[] {
  if (r.orientation === "horizontal") {
    return [toKey(r.x, r.y), toKey(r.x + 1, r.y)];
  }
  return [toKey(r.x, r.y), toKey(r.x, r.y + 1)];
}

// Every cell occupied by anything in the design (cubes + rectangle cells).
export function occupiedCellKeys(design: Design): Set<CubeKey> {
  const set = new Set<CubeKey>(design.cubes);
  for (const r of design.rectangles) {
    for (const k of rectangleCells(r)) set.add(k);
  }
  return set;
}
