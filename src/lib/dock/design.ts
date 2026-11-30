import { produce } from "immer";
import { pruneInvalidFenders } from "./fenders";
import { occupiedCellKeys, rectangleCells } from "./occupancy";
import {
  Bounds,
  CUBE_SIZE_MM,
  CubeCoord,
  CubeKey,
  CubeType,
  Design,
  DesignMeta,
  Dimensions,
  fromKey,
  toKey,
} from "./types";

export function createEmptyDesign(name = "Untitled dock"): Design {
  const now = new Date().toISOString();
  const meta: DesignMeta = {
    id: cryptoRandomId(),
    name,
    createdAt: now,
    updatedAt: now,
  };
  return {
    version: 1,
    meta,
    cubes: [],
    cubeTypes: {},
    rectangles: [],
    fenders: [],
  };
}

// True when the cell is occupied by a rectangle — blocks cube placement.
function cellTakenByRectangle(design: Design, x: number, y: number): boolean {
  const key = toKey(x, y);
  for (const r of design.rectangles) {
    if (rectangleCells(r).includes(key)) return true;
  }
  return false;
}

export function hasCube(design: Design, x: number, y: number): boolean {
  return design.cubes.includes(toKey(x, y));
}

// Resolve the cube's type, defaulting to "standard" when the sparse map
// doesn't have an entry (missing key = standard).
export function getCubeType(design: Design, x: number, y: number): CubeType {
  return design.cubeTypes?.[toKey(x, y)] ?? "standard";
}

// Clicking an existing cube with a different variant selected re-types it.
// Placing the same variant on the same cell is a no-op.
export function addCube(
  design: Design,
  x: number,
  y: number,
  type: CubeType = "standard",
): Design {
  // Can't place a cube on a cell held by a rectangle.
  if (cellTakenByRectangle(design, x, y)) return design;
  const key = toKey(x, y);
  const existed = design.cubes.includes(key);
  const currentType = design.cubeTypes?.[key] ?? "standard";
  if (existed && currentType === type) return design;
  const next = produce(design, (draft) => {
    if (!existed) draft.cubes.push(key);
    draft.cubeTypes ??= {};
    if (type === "standard") delete draft.cubeTypes[key];
    else draft.cubeTypes[key] = type;
    draft.meta.updatedAt = new Date().toISOString();
  });
  return pruneInvalidFenders(next);
}

export function removeCube(design: Design, x: number, y: number): Design {
  const key = toKey(x, y);
  const idx = design.cubes.indexOf(key);
  if (idx === -1) return design;
  const next = produce(design, (draft) => {
    draft.cubes.splice(idx, 1);
    if (draft.cubeTypes) delete draft.cubeTypes[key];
    draft.meta.updatedAt = new Date().toISOString();
  });
  return pruneInvalidFenders(next);
}

// Drag-add applies the chosen variant to every cell in the range — new
// cells get created; existing cells are re-typed. Cells already held by a
// rectangle are skipped.
export function addRange(
  design: Design,
  from: CubeCoord,
  to: CubeCoord,
  type: CubeType = "standard",
): Design {
  const [x1, x2] = from.x <= to.x ? [from.x, to.x] : [to.x, from.x];
  const [y1, y2] = from.y <= to.y ? [from.y, to.y] : [to.y, from.y];
  const taken = occupiedCellKeys({ ...design, cubes: [] });
  const next = produce(design, (draft) => {
    const existing = new Set(draft.cubes);
    draft.cubeTypes ??= {};
    for (let x = x1; x <= x2; x++) {
      for (let y = y1; y <= y2; y++) {
        const key = toKey(x, y);
        if (taken.has(key)) continue; // rectangle owns this cell
        if (!existing.has(key)) {
          existing.add(key);
          draft.cubes.push(key);
        }
        if (type === "standard") delete draft.cubeTypes[key];
        else draft.cubeTypes[key] = type;
      }
    }
    draft.meta.updatedAt = new Date().toISOString();
  });
  return pruneInvalidFenders(next);
}

export function removeRange(
  design: Design,
  from: CubeCoord,
  to: CubeCoord,
): Design {
  const [x1, x2] = from.x <= to.x ? [from.x, to.x] : [to.x, from.x];
  const [y1, y2] = from.y <= to.y ? [from.y, to.y] : [to.y, from.y];
  const kill = new Set<CubeKey>();
  for (let x = x1; x <= x2; x++) {
    for (let y = y1; y <= y2; y++) kill.add(toKey(x, y));
  }
  const next = produce(design, (draft) => {
    draft.cubes = draft.cubes.filter((k) => !kill.has(k));
    if (draft.cubeTypes) {
      for (const k of kill) delete draft.cubeTypes[k];
    }
    draft.meta.updatedAt = new Date().toISOString();
  });
  return pruneInvalidFenders(next);
}

export function getBounds(design: Design): Bounds | null {
  const occupied = occupiedCellKeys(design);
  if (occupied.size === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const key of occupied) {
    const { x, y } = fromKey(key);
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

export function getDimensions(design: Design): Dimensions | null {
  const b = getBounds(design);
  if (!b) return null;
  const widthMm = b.width * CUBE_SIZE_MM;
  const heightMm = b.height * CUBE_SIZE_MM;
  return {
    widthMm,
    heightMm,
    widthM: widthMm / 1000,
    heightM: heightMm / 1000,
  };
}

function cryptoRandomId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `d_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
}
