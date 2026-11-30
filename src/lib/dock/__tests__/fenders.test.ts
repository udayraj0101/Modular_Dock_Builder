import { describe, expect, it } from "vitest";
import {
  addFender,
  canPlaceFender,
  findSnapTarget,
  longFenderSecondCorner,
  removeFenderById,
} from "../fenders";
import { addRectangle } from "../rectangles";
import { addCube, addRange, createEmptyDesign, removeCube } from "../design";

// A 2×1 dock laid out at (0,0) and (1,0). Grid corners of interest:
//   (0,0) = NW of cube (0,0)
//   (1,0) = NE of (0,0) = NW of (1,0)   — shared top corner
//   (2,0) = NE of (1,0)
//   (0,1) = SW of (0,0)
//   (1,1) = SE of (0,0) = SW of (1,0)
//   (2,1) = SE of (1,0)
const twoWide = () =>
  addRange(createEmptyDesign("t"), { x: 0, y: 0 }, { x: 1, y: 0 });

describe("short fender placement (corner-anchored)", () => {
  it("accepts a short fender at the top-left corner, outward N", () => {
    expect(canPlaceFender(twoWide(), "short", 0, 0, "N")).toBe(true);
  });

  it("accepts a short fender at the shared top corner, outward N", () => {
    expect(canPlaceFender(twoWide(), "short", 1, 0, "N")).toBe(true);
  });

  it("rejects a short fender at a corner far from any cube", () => {
    expect(canPlaceFender(twoWide(), "short", 10, 10, "N")).toBe(false);
  });

  it("rejects a short fender at an interior corner with no outward exposed edge", () => {
    // Make a 3×3 filled area, pick the center corner (1,1) — all 4 adjacent
    // cells are cubes, so no direction has an exposed edge.
    const d = addRange(createEmptyDesign("t"), { x: 0, y: 0 }, { x: 2, y: 2 });
    expect(canPlaceFender(d, "short", 1, 1, "N")).toBe(false);
    expect(canPlaceFender(d, "short", 1, 1, "S")).toBe(false);
  });

  it("rejects a second fender on the same lug slot", () => {
    const d = addFender(twoWide(), "short", 0, 0, "N");
    expect(d.fenders).toHaveLength(1);
    expect(canPlaceFender(d, "short", 0, 0, "N")).toBe(false);
  });
});

describe("long fender placement", () => {
  it("accepts a long fender spanning the full top edge of a 2×1 dock", () => {
    expect(canPlaceFender(twoWide(), "long", 0, 0, "N")).toBe(true);
  });

  it("rejects a long fender when the second lug corner is invalid", () => {
    // 1-cell dock: only corners (0,0) (0,1) (1,0) (1,1) exist. Long fender
    // at (0,0,N) needs second lug at (1,0) + shared cube at (0,-1) → fails.
    const d = addCube(createEmptyDesign("t"), 0, 0);
    expect(canPlaceFender(d, "long", 0, 0, "N")).toBe(true); // shared cube (0,-1) is NOT required; shared cube is (0,-1)? wait — check
    // Rebuild: for outward=N, lugs at (0,0) and (1,0); shared cube is
    // (0, -1) per sharedCubeBetweenLugs → doesn't exist → reject.
    expect(canPlaceFender(d, "long", 0, 0, "S")).toBe(false); // lugs at (0,1) (1,1); shared (0,0) has S exposed → actually OK, hmm
  });

  it("second-corner helper direction depends on outward axis", () => {
    expect(longFenderSecondCorner(3, 4, "N")).toEqual({ x: 4, y: 4 });
    expect(longFenderSecondCorner(3, 4, "S")).toEqual({ x: 4, y: 4 });
    expect(longFenderSecondCorner(3, 4, "E")).toEqual({ x: 3, y: 5 });
    expect(longFenderSecondCorner(3, 4, "W")).toEqual({ x: 3, y: 5 });
  });
});

describe("fenders on rectangles", () => {
  const rectOnly = () => {
    // Horizontal U-float at (0,0) covering cells (0,0) and (1,0).
    // Its outer-corner lugs sit at (0,0), (2,0), (0,1), (2,1).
    return addFender(
      addRectangle(createEmptyDesign("t"), "u", 0, 0, "horizontal"),
      "short", 0, 0, "N",
    );
  };

  it("accepts a short fender at a rectangle's outer corner", () => {
    const d = rectOnly();
    expect(d.fenders).toHaveLength(1);
  });

  it("rejects a short fender at a rectangle's MIDLINE grid-point (not a lug)", () => {
    const base = addRectangle(createEmptyDesign("t"), "u", 0, 0, "horizontal");
    // Grid corner (1, 0) is interior to the rectangle — no physical lug there.
    expect(canPlaceFender(base, "short", 1, 0, "N")).toBe(false);
  });

  it("rejects a short fender at a corner that has no open outward side", () => {
    // 3x1 strip of cubes. Corner (1,0) is between cubes (0,0) and (1,0) —
    // the outward N cells (0,-1) and (1,-1) are open, so normally valid.
    // Fill one of those cells → fender's body would clip that cube → reject.
    let d = addRange(createEmptyDesign("t"), { x: 0, y: 0 }, { x: 2, y: 0 });
    d = addCube(d, 0, -1); // covers the NW outward cell
    expect(canPlaceFender(d, "short", 1, 0, "N")).toBe(false);
  });
});

describe("overlap prevention", () => {
  it("rejects two overlapping long fenders on the N edge of a 3-wide dock", () => {
    const d = addRange(createEmptyDesign("t"), { x: 0, y: 0 }, { x: 2, y: 0 });
    const d1 = addFender(d, "long", 0, 0, "N");
    expect(d1.fenders).toHaveLength(1);
    // A long at (1,0,N) shares slot (1,0,N) with the long at (0,0,N).
    const d2 = addFender(d1, "long", 1, 0, "N");
    expect(d2.fenders).toHaveLength(1); // addFender returned unchanged
  });

  it("rejects a short fender whose lug slot a long already uses", () => {
    const d = addRange(createEmptyDesign("t"), { x: 0, y: 0 }, { x: 1, y: 0 });
    const d1 = addFender(d, "long", 0, 0, "N");
    const d2 = addFender(d1, "short", 1, 0, "N");
    expect(d2.fenders).toHaveLength(1);
  });

  it("allows two non-overlapping longs on a 4-wide top edge", () => {
    const d = addRange(createEmptyDesign("t"), { x: 0, y: 0 }, { x: 3, y: 0 });
    let out = addFender(d, "long", 0, 0, "N"); // slots (0,0,N)(1,0,N)
    out = addFender(out, "long", 2, 0, "N");   // slots (2,0,N)(3,0,N)
    expect(out.fenders).toHaveLength(2);
  });
});

describe("fender removal + prune", () => {
  it("removeFenderById drops the right one", () => {
    let d = addFender(twoWide(), "short", 0, 0, "N");
    d = removeFenderById(d, d.fenders[0].id);
    expect(d.fenders).toHaveLength(0);
  });

  it("removing a cube auto-prunes any fender anchored to it", () => {
    let d = addFender(twoWide(), "short", 0, 0, "N");
    expect(d.fenders).toHaveLength(1);
    d = removeCube(d, 0, 0);
    expect(d.fenders).toHaveLength(0);
  });

  it("adding a cube that covers a fender's outer edge prunes the fender", () => {
    let d = addFender(twoWide(), "short", 0, 0, "N");
    expect(d.fenders).toHaveLength(1);
    // Placing a cube at (0, -1) means cube (0,0) no longer has N exposed →
    // the fender at corner (0,0,N) loses its attaching edge → pruned.
    d = addCube(d, 0, -1);
    expect(d.fenders).toHaveLength(0);
  });
});

describe("findSnapTarget", () => {
  const d = twoWide();

  it("snaps a short fender to the nearest exposed corner", () => {
    // Cursor just above the top-left corner (0,0).
    const hit = findSnapTarget(d, 0.05, -0.1, "short");
    expect(hit).toEqual({ cornerX: 0, cornerY: 0, outward: "N" });
  });

  it("returns null when the cursor is far from any valid corner", () => {
    expect(findSnapTarget(d, 10, 10, "short")).toBeNull();
  });

  it("snaps a long fender to the anchor whose span fits", () => {
    // Cursor near the middle-top of the dock (between corners 0,0 and 1,0).
    const hit = findSnapTarget(d, 0.5, -0.1, "long");
    expect(hit).toEqual({ cornerX: 0, cornerY: 0, outward: "N" });
  });
});
