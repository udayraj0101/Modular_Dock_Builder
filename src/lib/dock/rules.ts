import { Design } from "./types";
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

export type BomResult = {
  cubeCount: number;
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
    internalConnections: number;
    exposedEdges: number;
    fourWayIntersections: number;
    shortFenders: number;
    longFenders: number;
  }) => BomLine[];
};

export const placeholderRules: BomRules = {
  computeLines: ({
    cubeCount,
    internalConnections,
    exposedEdges,
    fourWayIntersections,
    shortFenders,
    longFenders,
  }) => {
    const lines: BomLine[] = [
      { code: "CUBE-500", label: "500×500×400 mm float", quantity: cubeCount },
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
    ];
    if (shortFenders > 0) {
      lines.push({ code: "FENDER-SHORT", label: "Short fender", quantity: shortFenders });
    }
    if (longFenders > 0) {
      lines.push({ code: "FENDER-LONG", label: "Long fender (double)", quantity: longFenders });
    }
    return lines;
  },
};

export function computeBom(design: Design, rules: BomRules = placeholderRules): BomResult {
  const cubeCount = design.cubes.length;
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
    internalConnections,
    exposedEdges,
    fourWayIntersections,
    shortFenders,
    longFenders,
    lines: rules.computeLines({
      cubeCount,
      internalConnections,
      exposedEdges,
      fourWayIntersections,
      shortFenders,
      longFenders,
    }),
  };
}
