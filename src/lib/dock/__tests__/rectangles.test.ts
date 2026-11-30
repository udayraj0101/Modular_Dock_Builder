import { describe, expect, it } from "vitest";
import {
  addRectangle,
  canPlaceRectangle,
  findRectangleAtCell,
  rectangleCells,
  removeRectangleById,
} from "../rectangles";
import { addCube, addRange, createEmptyDesign } from "../design";
import {
  countExposedEdges,
  countFourWayIntersections,
  countInternalConnections,
  getExposedEdges,
} from "../adjacency";
import { isConnected } from "../connectivity";
import { toKey } from "../types";

describe("rectangle placement", () => {
  const empty = () => createEmptyDesign("t");

  it("horizontal rectangle at (0,0) occupies (0,0) + (1,0)", () => {
    const d = addRectangle(empty(), "u", 0, 0, "horizontal");
    expect(d.rectangles).toHaveLength(1);
    expect(rectangleCells(d.rectangles[0])).toEqual([toKey(0, 0), toKey(1, 0)]);
  });

  it("vertical rectangle at (0,0) occupies (0,0) + (0,1)", () => {
    const d = addRectangle(empty(), "u", 0, 0, "vertical");
    expect(rectangleCells(d.rectangles[0])).toEqual([toKey(0, 0), toKey(0, 1)]);
  });

  it("rejects placement when either cell is already taken by a cube", () => {
    const d = addCube(empty(), 1, 0);
    expect(canPlaceRectangle(d, "u", 0, 0, "horizontal")).toBe(false);
    const after = addRectangle(d, "u", 0, 0, "horizontal");
    expect(after.rectangles).toHaveLength(0);
  });

  it("rejects placement when overlapping another rectangle", () => {
    const d = addRectangle(empty(), "u", 0, 0, "horizontal");
    // Would cover (1,0) + (2,0) — overlaps at (1,0).
    expect(canPlaceRectangle(d, "u", 1, 0, "horizontal")).toBe(false);
  });

  it("blocks addCube on a cell held by a rectangle", () => {
    let d = addRectangle(empty(), "u", 0, 0, "horizontal");
    d = addCube(d, 1, 0); // (1,0) is held by the rectangle
    expect(d.cubes).toHaveLength(0);
  });

  it("addRange skips cells owned by a rectangle", () => {
    let d = addRectangle(empty(), "u", 1, 0, "horizontal"); // covers (1,0)(2,0)
    d = addRange(d, { x: 0, y: 0 }, { x: 3, y: 0 }); // tries to paint 4 cells
    // Only (0,0) and (3,0) should land — (1,0) and (2,0) are taken.
    expect(new Set(d.cubes)).toEqual(new Set([toKey(0, 0), toKey(3, 0)]));
  });

  it("removeRectangleById drops it and frees its cells", () => {
    let d = addRectangle(empty(), "u", 0, 0, "horizontal");
    const id = d.rectangles[0].id;
    d = removeRectangleById(d, id);
    expect(d.rectangles).toHaveLength(0);
    // Cells free again.
    expect(canPlaceRectangle(d, "u", 0, 0, "horizontal")).toBe(true);
  });

  it("findRectangleAtCell returns the covering rectangle", () => {
    const d = addRectangle(empty(), "u", 3, 5, "vertical");
    expect(findRectangleAtCell(d, 3, 5)?.id).toBe(d.rectangles[0].id);
    expect(findRectangleAtCell(d, 3, 6)?.id).toBe(d.rectangles[0].id);
    expect(findRectangleAtCell(d, 3, 7)).toBeNull();
  });
});

describe("rectangles participate in adjacency / connectivity", () => {
  it("a cube touching a rectangle is counted as connected", () => {
    // Rectangle covers (0,0)(1,0); cube at (2,0) is east-adjacent to (1,0).
    let d = addRectangle(createEmptyDesign("t"), "u", 0, 0, "horizontal");
    d = addCube(d, 2, 0);
    expect(isConnected(d)).toBe(true);
  });

  it("internal connections count only cross-piece edges (within-rectangle edges are free)", () => {
    let d = addRectangle(createEmptyDesign("t"), "u", 0, 0, "horizontal");
    d = addCube(d, 2, 0);
    // One bolt — between the rectangle's east cell (1,0) and the cube (2,0).
    // The (0,0)↔(1,0) edge is internal to the rectangle (one physical piece)
    // and does NOT need a bolt.
    expect(countInternalConnections(d)).toBe(1);
  });

  it("exposed edges treat a rectangle as its two cells for the perimeter", () => {
    const d = addRectangle(createEmptyDesign("t"), "u", 0, 0, "horizontal");
    // A 2×1 has perimeter of 6 unit edges (2 top, 2 bottom, 1 left, 1 right).
    expect(countExposedEdges(d)).toBe(6);
    const edges = getExposedEdges(d);
    // Left cell has exposed N, S, W. Right cell has exposed N, S, E.
    expect(edges[toKey(0, 0)]?.sort()).toEqual(["N", "S", "W"]);
    expect(edges[toKey(1, 0)]?.sort()).toEqual(["E", "N", "S"]);
  });

  it("stacking two horizontal rectangles does not create a center-pin junction", () => {
    // 2 horizontal rects stacked vertically share only 2 outer-corner lugs
    // (at (0,1) and (2,1)) — each with 2 pieces meeting, not 4. No pin.
    let d = addRectangle(createEmptyDesign("t"), "u", 0, 0, "horizontal");
    d = addRectangle(d, "u", 0, 1, "horizontal");
    expect(countFourWayIntersections(d)).toBe(0);
  });

  it("four rectangles arranged 2×2 create a center pin at the shared corner", () => {
    // Top-left (0,0)(1,0), top-right (2,0)(3,0), bottom-left (0,1)(1,1),
    // bottom-right (2,1)(3,1). At grid corner (2,1) all four rectangles
    // meet with an outer corner each → 4 lugs → one center pin.
    let d = addRectangle(createEmptyDesign("t"), "u", 0, 0, "horizontal");
    d = addRectangle(d, "u", 2, 0, "horizontal");
    d = addRectangle(d, "u", 0, 1, "horizontal");
    d = addRectangle(d, "u", 2, 1, "horizontal");
    expect(countFourWayIntersections(d)).toBe(1);
  });
});
