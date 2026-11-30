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
  fenders: Fender[];
};

export function toKey(x: number, y: number): CubeKey {
  return `${x},${y}` as CubeKey;
}

export function fromKey(key: CubeKey): CubeCoord {
  const [x, y] = key.split(",").map(Number);
  return { x, y };
}
