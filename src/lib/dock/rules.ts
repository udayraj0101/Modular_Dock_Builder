import type { CubeType, Design } from "./types";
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

export type BomResult = {
  cubeCount: number;
  cubeCountsByType: FloatCountsByType;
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
    internalConnections: number;
    exposedEdges: number;
    fourWayIntersections: number;
    shortFenders: number;
    longFenders: number;
  }) => BomLine[];
};

// Client-supplied codes (from the 2D Assets sheet) for each float variant.
// Order defines BOM line order — standard first, then variants.
const FLOAT_LINES: Array<{ type: CubeType; code: string; label: string }> = [
  { type: "standard", code: "MD-F-STD", label: "Standard float (500×500×400)" },
  { type: "v", code: "MD-F-V", label: "V float (500×500×345)" },
  { type: "ramp-v", code: "MD-F-VR", label: "Ramp V float (500×500×345)" },
];

export const placeholderRules: BomRules = {
  computeLines: ({
    cubeCountsByType,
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

export function computeBom(design: Design, rules: BomRules = placeholderRules): BomResult {
  const cubeCount = design.cubes.length;
  const cubeCountsByType = countCubesByType(design);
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
    internalConnections,
    exposedEdges,
    fourWayIntersections,
    shortFenders,
    longFenders,
    lines: rules.computeLines({
      cubeCount,
      cubeCountsByType,
      internalConnections,
      exposedEdges,
      fourWayIntersections,
      shortFenders,
      longFenders,
    }),
  };
}
