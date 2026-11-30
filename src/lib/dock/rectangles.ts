import { produce } from "immer";
import { pruneInvalidFenders } from "./fenders";
import { occupiedCellKeys, rectangleCells } from "./occupancy";
import type {
  Design,
  RectOrientation,
  RectType,
  Rectangle,
} from "./types";
import { toKey } from "./types";

// Re-export so callers that want the geometry helpers don't have to know
// about the occupancy module. Pure utilities live there to avoid cycles.
export { rectangleCells, occupiedCellKeys };

export function rectangleId(
  type: RectType,
  x: number,
  y: number,
  orientation: RectOrientation,
): string {
  return `R:${type}:${x},${y}:${orientation}`;
}

// A placement is valid when neither of the rectangle's two cells is already
// taken by a cube or by any existing rectangle.
export function canPlaceRectangle(
  design: Design,
  type: RectType,
  x: number,
  y: number,
  orientation: RectOrientation,
): boolean {
  const candidate: Rectangle = { id: "", type, x, y, orientation };
  const want = rectangleCells(candidate);
  const taken = occupiedCellKeys(design);
  return want.every((k) => !taken.has(k));
}

export function addRectangle(
  design: Design,
  type: RectType,
  x: number,
  y: number,
  orientation: RectOrientation,
): Design {
  if (!canPlaceRectangle(design, type, x, y, orientation)) return design;
  const rect: Rectangle = {
    id: rectangleId(type, x, y, orientation),
    type,
    x,
    y,
    orientation,
  };
  const next = produce(design, (draft) => {
    draft.rectangles.push(rect);
    draft.meta.updatedAt = new Date().toISOString();
  });
  return pruneInvalidFenders(next);
}

export function removeRectangleById(design: Design, id: string): Design {
  const idx = design.rectangles.findIndex((r) => r.id === id);
  if (idx === -1) return design;
  const next = produce(design, (draft) => {
    draft.rectangles.splice(idx, 1);
    draft.meta.updatedAt = new Date().toISOString();
  });
  return pruneInvalidFenders(next);
}

// Find a rectangle under the given cell, if any.
export function findRectangleAtCell(
  design: Design,
  x: number,
  y: number,
): Rectangle | null {
  const key = toKey(x, y);
  for (const r of design.rectangles) {
    if (rectangleCells(r).includes(key)) return r;
  }
  return null;
}
