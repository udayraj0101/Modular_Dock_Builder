export const CUBE_SIZE_MM = 500;
export const CUBE_HEIGHT_MM = 400;

export type CubeCoord = { x: number; y: number };

export type CubeKey = `${number},${number}`;

export type Edge = "N" | "E" | "S" | "W";

export type ExposedEdges = Record<CubeKey, Edge[]>;

export type Bounds = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
};

export type Dimensions = {
  widthMm: number;
  heightMm: number;
  widthM: number;
  heightM: number;
};

export type DesignMeta = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
};

// Square-footprint float variants — all occupy one 500×500 grid cell and
// share the same adjacency / fender / BOM-footprint logic. They differ only
// in the art drawn in the 2D canvas and in the BOM line code.
//   standard: MD-F-STD, 500×500×400
//   v:        MD-F-V,   500×500×345
//   ramp-v:   MD-F-VR,  500×500×345
export type CubeType = "standard" | "v" | "ramp-v";

// Rectangular U-float variants — all occupy a 2×1 (or 1×2 when rotated)
// footprint of 500 mm cells (physically 1000×500 mm). They differ only in
// the art and BOM code.
//   u:            MD-F-U,   1000×500×400
//   low-u-roller: MD-F-ULR, 1000×500×300
//   high-u:       MD-F-UH,  1000×500×400
export type RectType = "u" | "low-u-roller" | "high-u";

export type RectOrientation = "horizontal" | "vertical"; // 2×1 vs 1×2

// A rectangle anchored at its top-left cell (x, y). Horizontal spans cells
// (x, y) and (x+1, y); vertical spans (x, y) and (x, y+1). No other rect or
// cube may share either cell.
export type Rectangle = {
  id: string;
  type: RectType;
  x: number;
  y: number;
  orientation: RectOrientation;
};

export type FenderType = "short" | "long";

// A fender's lug attaches to a GRID CORNER on the outer perimeter of the
// dock (where two cube corner-lugs meet). The body hangs away from the dock
// in the `outward` direction. Short fenders have one lug; long fenders have
// two lugs 1 cell apart along the edge direction (east-adjacent for N/S
// outward, south-adjacent for E/W outward).
export type Fender = {
  id: string;
  type: FenderType;
  cornerX: number;
  cornerY: number;
  outward: Edge;
};

export type Design = {
  version: 1;
  meta: DesignMeta;
  cubes: CubeKey[];
  // Sparse map of non-default cube types. A missing key means "standard" —
  // keeps the JSON small and old saved designs (pre-cubeTypes) parse cleanly.
  cubeTypes?: Partial<Record<CubeKey, CubeType>>;
  rectangles: Rectangle[];
  fenders: Fender[];
};

export function toKey(x: number, y: number): CubeKey {
  return `${x},${y}` as CubeKey;
}

export function fromKey(key: CubeKey): CubeCoord {
  const [x, y] = key.split(",").map(Number);
  return { x, y };
}
