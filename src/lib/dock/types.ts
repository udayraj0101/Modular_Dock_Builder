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
  fenders: Fender[];
};

export function toKey(x: number, y: number): CubeKey {
  return `${x},${y}` as CubeKey;
}

export function fromKey(key: CubeKey): CubeCoord {
  const [x, y] = key.split(",").map(Number);
  return { x, y };
}
