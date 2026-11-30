import { describe, expect, it } from "vitest";
import {
  computeBom,
  placeholderRules,
  type FloatCountsByType,
  type RectCountsByType,
} from "../rules";
import { fixturePontoon8x2, fixtureRect3x2 } from "./fixtures";

const ZERO_COUNTS: FloatCountsByType = { standard: 0, v: 0, "ramp-v": 0 };
const ZERO_RECTS: RectCountsByType = { u: 0, "low-u-roller": 0, "high-u": 0 };

describe("BOM computation", () => {
  it("rect 3x2 placeholder BOM lines line up with cube/edge counts", () => {
    const bom = computeBom(fixtureRect3x2);
    expect(bom.cubeCount).toBe(24);
    expect(bom.exposedEdges).toBe(20);
    expect(bom.internalConnections).toBe(38);
    expect(bom.fourWayIntersections).toBe(15);
    // All cubes default to "standard" → MD-F-STD line shows the full count.
    const stdLine = bom.lines.find((l) => l.code === "MD-F-STD");
    expect(stdLine?.quantity).toBe(24);
    const pin = bom.lines.find((l) => l.code === "PIN-CENTER");
    expect(pin?.quantity).toBe(15);
  });

  it("uses injected rules over the placeholder", () => {
    const custom = computeBom(fixturePontoon8x2, {
      computeLines: ({ cubeCount }) => [
        { code: "X", label: "custom", quantity: cubeCount * 2 },
      ],
    });
    expect(custom.lines).toEqual([
      { code: "X", label: "custom", quantity: 128 },
    ]);
  });

  it("placeholder rules omit float lines when count is zero", () => {
    const bom = placeholderRules.computeLines({
      cubeCount: 0,
      cubeCountsByType: ZERO_COUNTS,
      rectCountsByType: ZERO_RECTS,
      internalConnections: 0,
      exposedEdges: 0,
      fourWayIntersections: 0,
      shortFenders: 0,
      longFenders: 0,
    });
    // Only the three connection/edge placeholder lines; no float lines when
    // every type is zero.
    expect(bom.map((l) => l.code)).toEqual(["CONN-PIN", "PIN-CENTER", "EDGE-CAP"]);
  });

  it("placeholder rules add fender lines only when non-zero", () => {
    const bom = placeholderRules.computeLines({
      cubeCount: 1,
      cubeCountsByType: { ...ZERO_COUNTS, standard: 1 },
      rectCountsByType: ZERO_RECTS,
      internalConnections: 0,
      exposedEdges: 4,
      fourWayIntersections: 0,
      shortFenders: 2,
      longFenders: 1,
    });
    expect(bom.map((l) => l.code)).toEqual([
      "MD-F-STD",
      "CONN-PIN",
      "PIN-CENTER",
      "EDGE-CAP",
      "FENDER-SHORT",
      "FENDER-LONG",
    ]);
  });

  it("counts each float type into its own BOM line", () => {
    const bom = placeholderRules.computeLines({
      cubeCount: 6,
      cubeCountsByType: { standard: 2, v: 3, "ramp-v": 1 },
      rectCountsByType: ZERO_RECTS,
      internalConnections: 0,
      exposedEdges: 0,
      fourWayIntersections: 0,
      shortFenders: 0,
      longFenders: 0,
    });
    const codes = bom.map((l) => ({ code: l.code, qty: l.quantity }));
    expect(codes).toContainEqual({ code: "MD-F-STD", qty: 2 });
    expect(codes).toContainEqual({ code: "MD-F-V", qty: 3 });
    expect(codes).toContainEqual({ code: "MD-F-VR", qty: 1 });
  });

  it("counts each rectangle type on its own line (one line per rectangle, not per cell)", () => {
    const bom = placeholderRules.computeLines({
      cubeCount: 0,
      cubeCountsByType: ZERO_COUNTS,
      rectCountsByType: { u: 2, "low-u-roller": 1, "high-u": 0 },
      internalConnections: 0,
      exposedEdges: 0,
      fourWayIntersections: 0,
      shortFenders: 0,
      longFenders: 0,
    });
    const codes = bom.map((l) => ({ code: l.code, qty: l.quantity }));
    expect(codes).toContainEqual({ code: "MD-F-U", qty: 2 });
    expect(codes).toContainEqual({ code: "MD-F-ULR", qty: 1 });
    expect(codes.find((c) => c.code === "MD-F-UH")).toBeUndefined();
  });
});
