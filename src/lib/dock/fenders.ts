import { produce } from "immer";
import type { Design, Edge, Fender, FenderType } from "./types";
import { toKey } from "./types";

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

// A grid corner (cx, cy) can anchor a short fender with outward=D if at
// least one of the two cubes "behind" the corner (opposite to D) exists and
// has its D-side edge exposed.
//
// Example outward=N: body is above the corner, so the attaching cubes sit
// below the corner — cells (cx-1, cy-1) and (cx, cy-1). At least one must
// exist with N exposed.
export function canAnchorShortFender(
  design: Design,
  cornerX: number,
  cornerY: number,
  outward: Edge,
): boolean {
  const cubes = new Set(design.cubes);
  const attachingCells = behindCorner(cornerX, cornerY, outward);
  for (const { x, y } of attachingCells) {
    const key = toKey(x, y);
    if (!cubes.has(key)) continue;
    // Opposite of outward is the edge name on the cube pointing back
    // toward the corner — no wait, the cube is behind the corner, and its
    // outward-facing edge is what connects to the fender. So the cube's
    // "outward" side is the exposed edge we need.
    if (isCubeEdgeExposed(design, x, y, outward)) return true;
  }
  return false;
}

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
    // Plus: both lugs must sit on the SAME continuous exposed edge — the
    // "shared" cube between them must exist with `outward` exposed.
    const shared = sharedCubeBetweenLugs(cornerX, cornerY, outward);
    if (!shared) return false;
    const key = toKey(shared.x, shared.y);
    if (!new Set(design.cubes).has(key)) return false;
    if (!isCubeEdgeExposed(design, shared.x, shared.y, outward)) return false;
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
  // Enumerate candidate corners by walking each cube's 4 corners, 4 outward
  // directions. Dedup via a seen-set.
  const seen = new Set<string>();
  let best: { cornerX: number; cornerY: number; outward: Edge; d: number } | null = null;
  for (const key of design.cubes) {
    const [cx, cy] = key.split(",").map(Number);
    const cornerCandidates: Array<[number, number]> = [
      [cx, cy],
      [cx + 1, cy],
      [cx, cy + 1],
      [cx + 1, cy + 1],
    ];
    for (const [cornerX, cornerY] of cornerCandidates) {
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
    }
  }
  if (!best) return null;
  return { cornerX: best.cornerX, cornerY: best.cornerY, outward: best.outward };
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

function isCubeEdgeExposed(
  design: Design,
  x: number,
  y: number,
  side: Edge,
): boolean {
  const cubes = new Set(design.cubes);
  if (!cubes.has(toKey(x, y))) return false;
  const { dx, dy } = NEIGHBOUR_OFFSET[side];
  return !cubes.has(toKey(x + dx, y + dy));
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
