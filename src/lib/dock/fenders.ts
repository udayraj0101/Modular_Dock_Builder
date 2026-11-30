import { produce } from "immer";
import { occupiedCellKeys } from "./occupancy";
import type { Design, Edge, Fender, FenderType } from "./types";
import { fromKey, toKey } from "./types";

export function fenderId(
  type: FenderType,
  cornerX: number,
  cornerY: number,
  outward: Edge,
): string {
  return `F:${type}:${cornerX},${cornerY}:${outward}`;
}

// For a long fender's two lugs: the second lug is one grid step along the
// edge direction. N/S outward → east step; E/W outward → south step.
export function longFenderSecondCorner(
  cornerX: number,
  cornerY: number,
  outward: Edge,
): { x: number; y: number } {
  if (outward === "N" || outward === "S") return { x: cornerX + 1, y: cornerY };
  return { x: cornerX, y: cornerY + 1 };
}

// Every lug slot a fender occupies — short = 1, long = 2. Used for
// overlap-detection: two fenders may not share any lug slot.
export function fenderLugSlots(f: Fender): Array<{
  x: number;
  y: number;
  outward: Edge;
}> {
  const first = { x: f.cornerX, y: f.cornerY, outward: f.outward };
  if (f.type === "short") return [first];
  const p = longFenderSecondCorner(f.cornerX, f.cornerY, f.outward);
  return [first, { x: p.x, y: p.y, outward: f.outward }];
}

// A grid corner (cx, cy) can anchor a short fender with outward=D when:
//   (a) (cx, cy) is a real LUG position of some piece (cube has lugs at all
//       4 of its cell corners; a rectangle has lugs only at its 4 OUTER
//       corners — midline grid-points inside a rect are NOT lugs).
//   (b) At least one piece occupies a cell on the opposite-of-D side of the
//       corner (so the fender has something physical to clip onto).
//   (c) At least one cell on the D side of the corner is empty (so the body
//       hangs into open water rather than pushing into another piece).
export function canAnchorShortFender(
  design: Design,
  cornerX: number,
  cornerY: number,
  outward: Edge,
): boolean {
  if (!isLugCorner(design, cornerX, cornerY)) return false;

  const occupied = occupiedCellKeys(design);
  const inward = behindCorner(cornerX, cornerY, outward);
  const hasAttaching = inward.some(({ x, y }) => occupied.has(toKey(x, y)));
  if (!hasAttaching) return false;

  // ALL cells on the outward side of the corner must be empty — otherwise
  // the fender body (which spans half a cell each side of the lug) would
  // overlap a piece. Using behindCorner with the opposite direction gives
  // us exactly those 2 cells.
  const opposite = OPPOSITE[outward];
  const outwardCells = behindCorner(cornerX, cornerY, opposite);
  return outwardCells.every(({ x, y }) => !occupied.has(toKey(x, y)));
}

// True when at least one piece has a corner-lug at (cornerX, cornerY).
function isLugCorner(design: Design, cornerX: number, cornerY: number): boolean {
  for (const key of design.cubes) {
    const { x, y } = fromKey(key);
    if (
      (cornerX === x || cornerX === x + 1) &&
      (cornerY === y || cornerY === y + 1)
    ) {
      return true;
    }
  }
  for (const r of design.rectangles) {
    const w = r.orientation === "horizontal" ? 2 : 1;
    const h = r.orientation === "horizontal" ? 1 : 2;
    if (
      (cornerX === r.x || cornerX === r.x + w) &&
      (cornerY === r.y || cornerY === r.y + h)
    ) {
      return true;
    }
  }
  return false;
}

const OPPOSITE: Record<Edge, Edge> = { N: "S", S: "N", E: "W", W: "E" };

export function canPlaceFender(
  design: Design,
  type: FenderType,
  cornerX: number,
  cornerY: number,
  outward: Edge,
): boolean {
  if (!canAnchorShortFender(design, cornerX, cornerY, outward)) return false;
  if (type === "long") {
    const p = longFenderSecondCorner(cornerX, cornerY, outward);
    if (!canAnchorShortFender(design, p.x, p.y, outward)) return false;
    // Plus: the cell between the two lugs on the inward side must be
    // occupied AND its outward side empty, so the fender's body actually
    // bridges a continuous dock edge.
    const shared = sharedCubeBetweenLugs(cornerX, cornerY, outward);
    if (!shared) return false;
    const occupiedCells = occupiedCellKeys(design);
    if (!occupiedCells.has(toKey(shared.x, shared.y))) return false;
    const off = NEIGHBOUR_OFFSET[outward];
    if (occupiedCells.has(toKey(shared.x + off.dx, shared.y + off.dy))) {
      return false;
    }
  }
  // No other fender occupying any of the lug slots we'd use.
  const occupied = occupiedLugSlots(design);
  const candidate: Fender = {
    id: "",
    type,
    cornerX,
    cornerY,
    outward,
  };
  for (const slot of fenderLugSlots(candidate)) {
    if (occupied.has(lugSlotKey(slot.x, slot.y, slot.outward))) return false;
  }
  return true;
}

export function addFender(
  design: Design,
  type: FenderType,
  cornerX: number,
  cornerY: number,
  outward: Edge,
): Design {
  if (!canPlaceFender(design, type, cornerX, cornerY, outward)) return design;
  const fender: Fender = {
    id: fenderId(type, cornerX, cornerY, outward),
    type,
    cornerX,
    cornerY,
    outward,
  };
  return produce(design, (draft) => {
    draft.fenders.push(fender);
    draft.meta.updatedAt = new Date().toISOString();
  });
}

export function removeFenderById(design: Design, id: string): Design {
  const idx = design.fenders.findIndex((f) => f.id === id);
  if (idx === -1) return design;
  return produce(design, (draft) => {
    draft.fenders.splice(idx, 1);
    draft.meta.updatedAt = new Date().toISOString();
  });
}

// After cube mutations, drop any fender whose anchor is no longer valid.
export function pruneInvalidFenders(design: Design): Design {
  if (design.fenders.length === 0) return design;
  const keep = design.fenders.filter((f) =>
    canPlaceFender(withoutFender(design, f.id), f.type, f.cornerX, f.cornerY, f.outward),
  );
  if (keep.length === design.fenders.length) return design;
  return produce(design, (draft) => {
    draft.fenders = keep;
    draft.meta.updatedAt = new Date().toISOString();
  });
}

// Snap the cursor to the nearest valid fender placement. Returns the lug
// anchor + outward direction, or null if nothing's within reach.
export function findSnapTarget(
  design: Design,
  gx: number,
  gy: number,
  type: FenderType,
  maxDistanceCells = 0.9,
): { cornerX: number; cornerY: number; outward: Edge } | null {
  // Enumerate candidate corners from every piece in the design — cubes give
  // 4 corners each, rectangles give their 4 OUTER corners (midline grid
  // points are not lug positions). Dedup via a seen-set.
  const seen = new Set<string>();
  let best: { cornerX: number; cornerY: number; outward: Edge; d: number } | null = null;

  const consider = (cornerX: number, cornerY: number) => {
    for (const outward of ALL_SIDES) {
      const k = `${cornerX},${cornerY}:${outward}:${type}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (!canPlaceFender(design, type, cornerX, cornerY, outward)) continue;
      const mid = snapMidpoint(cornerX, cornerY, outward, type);
      const d = Math.hypot(gx - mid.x, gy - mid.y);
      if (d <= maxDistanceCells && (!best || d < best.d)) {
        best = { cornerX, cornerY, outward, d };
      }
    }
  };

  for (const key of design.cubes) {
    const [cx, cy] = key.split(",").map(Number);
    consider(cx, cy);
    consider(cx + 1, cy);
    consider(cx, cy + 1);
    consider(cx + 1, cy + 1);
  }
  for (const r of design.rectangles) {
    const w = r.orientation === "horizontal" ? 2 : 1;
    const h = r.orientation === "horizontal" ? 1 : 2;
    consider(r.x, r.y);
    consider(r.x + w, r.y);
    consider(r.x, r.y + h);
    consider(r.x + w, r.y + h);
  }

  const winner = best as { cornerX: number; cornerY: number; outward: Edge; d: number } | null;
  if (!winner) return null;
  return { cornerX: winner.cornerX, cornerY: winner.cornerY, outward: winner.outward };
}

// Nearest existing fender to the cursor — used for right-click removal.
export function findFenderNear(
  design: Design,
  gx: number,
  gy: number,
  maxDistanceCells = 0.9,
): Fender | null {
  let best: { f: Fender; d: number } | null = null;
  for (const f of design.fenders) {
    const mid = snapMidpoint(f.cornerX, f.cornerY, f.outward, f.type);
    const d = Math.hypot(gx - mid.x, gy - mid.y);
    if (d <= maxDistanceCells && (!best || d < best.d)) {
      best = { f, d };
    }
  }
  return best ? best.f : null;
}

// Snap-distance anchor: midpoint of the fender's body (short = lug position
// shifted slightly outward; long = midpoint between the two lugs).
function snapMidpoint(
  cornerX: number,
  cornerY: number,
  outward: Edge,
  type: FenderType,
): { x: number; y: number } {
  // Shift the lug point toward the water so the snap zone sits where the
  // user's cursor naturally hovers (outside the dock, not on it).
  const outwardShift = 0.2;
  const spanShift = type === "long" ? 0.5 : 0; // long midpoint is 0.5 along the edge
  switch (outward) {
    case "N":
      return { x: cornerX + spanShift, y: cornerY - outwardShift };
    case "S":
      return { x: cornerX + spanShift, y: cornerY + outwardShift };
    case "W":
      return { x: cornerX - outwardShift, y: cornerY + spanShift };
    case "E":
      return { x: cornerX + outwardShift, y: cornerY + spanShift };
  }
}

const ALL_SIDES: Edge[] = ["N", "E", "S", "W"];

// The two cube cells whose corner is at (cornerX, cornerY) on the side facing
// `outward`. They sit on the opposite side of the corner from the fender body.
//
// Cube (X, Y) occupies [X..X+1] × [Y..Y+1] in corner space, so corner (cx, cy)
// is the:   NW of cube (cx,     cy)
//           NE of cube (cx-1,   cy)
//           SW of cube (cx,     cy-1)
//           SE of cube (cx-1,   cy-1)
function behindCorner(
  cornerX: number,
  cornerY: number,
  outward: Edge,
): Array<{ x: number; y: number }> {
  switch (outward) {
    case "N":
      // Body north; cubes sit south of the corner with NW/NE corner at it.
      return [
        { x: cornerX - 1, y: cornerY },
        { x: cornerX, y: cornerY },
      ];
    case "S":
      // Body south; cubes sit north with SW/SE corner at it.
      return [
        { x: cornerX - 1, y: cornerY - 1 },
        { x: cornerX, y: cornerY - 1 },
      ];
    case "W":
      // Body west; cubes sit east with NW/SW corner at it.
      return [
        { x: cornerX, y: cornerY - 1 },
        { x: cornerX, y: cornerY },
      ];
    case "E":
      // Body east; cubes sit west with NE/SE corner at it.
      return [
        { x: cornerX - 1, y: cornerY - 1 },
        { x: cornerX - 1, y: cornerY },
      ];
  }
}

// For a long fender at (cx, cy) outward D: the ONE cube whose outward edge
// stretches between both lug positions. Derived from the same corner-to-cube
// mapping as behindCorner, but picking the cube that sits BETWEEN the two
// lugs (rather than either side).
function sharedCubeBetweenLugs(
  cornerX: number,
  cornerY: number,
  outward: Edge,
): { x: number; y: number } | null {
  switch (outward) {
    case "N":
      // Lugs at (cx,cy) and (cx+1,cy); the cube south of both with N exposed
      // is (cx, cy) — its N edge spans from (cx, cy) to (cx+1, cy).
      return { x: cornerX, y: cornerY };
    case "S":
      // Cube north of both lugs: (cx, cy-1); its S edge spans between them.
      return { x: cornerX, y: cornerY - 1 };
    case "W":
      // Lugs at (cx,cy) and (cx,cy+1); cube east of both with W exposed is
      // (cx, cy).
      return { x: cornerX, y: cornerY };
    case "E":
      // Cube west of both lugs: (cx-1, cy).
      return { x: cornerX - 1, y: cornerY };
  }
}

const NEIGHBOUR_OFFSET: Record<Edge, { dx: number; dy: number }> = {
  N: { dx: 0, dy: -1 },
  E: { dx: 1, dy: 0 },
  S: { dx: 0, dy: 1 },
  W: { dx: -1, dy: 0 },
};

function lugSlotKey(x: number, y: number, outward: Edge): string {
  return `${x},${y}:${outward}`;
}

function occupiedLugSlots(design: Design): Set<string> {
  const set = new Set<string>();
  for (const f of design.fenders) {
    for (const slot of fenderLugSlots(f)) {
      set.add(lugSlotKey(slot.x, slot.y, slot.outward));
    }
  }
  return set;
}

function withoutFender(design: Design, id: string): Design {
  // Cheap filter for reuse inside pruneInvalidFenders when checking whether
  // each existing fender would still be valid if re-placed.
  return {
    ...design,
    fenders: design.fenders.filter((f) => f.id !== id),
  };
}
