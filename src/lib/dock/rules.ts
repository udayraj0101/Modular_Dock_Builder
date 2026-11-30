import type { CubeType, Design, RectType } from "./types";
import {
  countExposedEdges,
  countFourWayIntersections,
  countInternalConnections,
} from "./adjacency";

export type BomLine = {
  code: string;
  label: string;
  quantity: number;
};

export type FloatCountsByType = Record<CubeType, number>;
export type RectCountsByType = Record<RectType, number>;

export type BomResult = {
  cubeCount: number;
  cubeCountsByType: FloatCountsByType;
  rectCountsByType: RectCountsByType;
  internalConnections: number;
  exposedEdges: number;
  fourWayIntersections: number;
  shortFenders: number;
  longFenders: number;
  lines: BomLine[];
};

export type BomRules = {
  computeLines: (input: {
    cubeCount: number;
    cubeCountsByType: FloatCountsByType;
    rectCountsByType: RectCountsByType;
    internalConnections: number;
    exposedEdges: number;
    fourWayIntersections: number;
    shortFenders: number;
    longFenders: number;
  }) => BomLine[];
};

// Client-supplied codes (from the 2D Assets sheet) for each float variant.
// Order defines BOM line order — squares first, then U-rectangles.
const FLOAT_LINES: Array<{ type: CubeType; code: string; label: string }> = [
  { type: "standard", code: "MD-F-STD", label: "Standard float (500×500×400)" },
  { type: "v", code: "MD-F-V", label: "V float (500×500×345)" },
  { type: "ramp-v", code: "MD-F-VR", label: "Ramp V float (500×500×345)" },
];

const RECT_LINES: Array<{ type: RectType; code: string; label: string }> = [
  { type: "u", code: "MD-F-U", label: "U float (1000×500×400)" },
  { type: "low-u-roller", code: "MD-F-ULR", label: "Low U float with roller (1000×500×300)" },
  { type: "high-u", code: "MD-F-UH", label: "High U float (1000×500×400)" },
];

export const placeholderRules: BomRules = {
  computeLines: ({
    cubeCountsByType,
    rectCountsByType,
    internalConnections,
    exposedEdges,
    fourWayIntersections,
    shortFenders,
    longFenders,
  }) => {
    const lines: BomLine[] = [];
    for (const { type, code, label } of FLOAT_LINES) {
      const qty = cubeCountsByType[type];
      if (qty > 0) lines.push({ code, label, quantity: qty });
    }
    for (const { type, code, label } of RECT_LINES) {
      const qty = rectCountsByType[type];
      if (qty > 0) lines.push({ code, label, quantity: qty });
    }
    lines.push(
      {
        code: "CONN-PIN",
        label: "Connection pin (placeholder — awaiting client spec)",
        quantity: internalConnections,
      },
      {
        code: "PIN-CENTER",
        label: "Center pin (placeholder — awaiting client spec)",
        quantity: fourWayIntersections,
      },
      {
        code: "EDGE-CAP",
        label: "Exposed-edge cap (placeholder — awaiting client spec)",
        quantity: exposedEdges,
      },
    );
    if (shortFenders > 0) {
      lines.push({ code: "FENDER-SHORT", label: "Short fender", quantity: shortFenders });
    }
    if (longFenders > 0) {
      lines.push({ code: "FENDER-LONG", label: "Long fender (double)", quantity: longFenders });
    }
    return lines;
  },
};

function countCubesByType(design: Design): FloatCountsByType {
  const counts: FloatCountsByType = { standard: 0, v: 0, "ramp-v": 0 };
  const typeMap = design.cubeTypes ?? {};
  for (const key of design.cubes) {
    const t = typeMap[key] ?? "standard";
    counts[t] = (counts[t] ?? 0) + 1;
  }
  return counts;
}

function countRectsByType(design: Design): RectCountsByType {
  const counts: RectCountsByType = { u: 0, "low-u-roller": 0, "high-u": 0 };
  for (const r of design.rectangles) counts[r.type] += 1;
  return counts;
}

export function computeBom(design: Design, rules: BomRules = placeholderRules): BomResult {
  const cubeCount = design.cubes.length;
  const cubeCountsByType = countCubesByType(design);
  const rectCountsByType = countRectsByType(design);
  const internalConnections = countInternalConnections(design);
  const exposedEdges = countExposedEdges(design);
  const fourWayIntersections = countFourWayIntersections(design);
  let shortFenders = 0;
  let longFenders = 0;
  for (const f of design.fenders) {
    if (f.type === "short") shortFenders++;
    else longFenders++;
  }
  return {
    cubeCount,
    cubeCountsByType,
    rectCountsByType,
    internalConnections,
    exposedEdges,
    fourWayIntersections,
    shortFenders,
    longFenders,
    lines: rules.computeLines({
      cubeCount,
      cubeCountsByType,
      rectCountsByType,
      internalConnections,
      exposedEdges,
      fourWayIntersections,
      shortFenders,
      longFenders,
    }),
  };
}
