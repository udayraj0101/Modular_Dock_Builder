import type {
  CubeType,
  Design,
  Edge,
  Fender,
  FenderType,
  RectOrientation,
  RectType,
  Rectangle,
  ExposedEdges,
} from "@/lib/dock/types";
import { fromKey } from "@/lib/dock/types";
import { getBounds, getDimensions, getCubeType } from "@/lib/dock/design";
import { getFourWayIntersections } from "@/lib/dock/adjacency";
import { fenderLugSlots } from "@/lib/dock/fenders";
import { cellSize, type Viewport } from "./viewport";

export type RenderOptions = {
  viewport: Viewport;
  design: Design;
  exposedEdges: ExposedEdges;
  hover?: { x: number; y: number; mode: "add" | "remove" } | null;
  drag?: {
    from: { x: number; y: number };
    to: { x: number; y: number };
    mode: "add" | "remove";
  } | null;
  fenderPreview?: {
    cornerX: number;
    cornerY: number;
    outward: Edge;
    type: FenderType;
  } | null;
  rectanglePreview?: {
    x: number;
    y: number;
    orientation: RectOrientation;
    type: RectType;
    valid: boolean;
  } | null;
  disconnected?: boolean;
  // Per-type cube art. Missing entry falls back to cubeImage (standard).
  cubeImage?: HTMLImageElement | null;
  cubeImages?: Partial<Record<CubeType, HTMLImageElement | null>>;
  rectangleImages?: Partial<Record<RectType, HTMLImageElement | null>>;
  pinImage?: HTMLImageElement | null;
  connectingPinImage?: HTMLImageElement | null;
  fenderShortImage?: HTMLImageElement | null;
  fenderLongImage?: HTMLImageElement | null;
};

// Center pin is drawn on top of the merged lugs at each 4-way intersection.
// Sized as a fraction of the cell so it scales with zoom. 0.28 = pin diameter
// is ~28% of one cell — matches the visual weight in the client's reference.
const PIN_SIZE_FRACTION = 0.28;

const COLOURS = {
  bgLine: "rgba(255,255,255,0.15)",
  bgAxis: "rgba(255,255,255,0.35)",
  cubeFill: "#94a3b8",
  cubeStroke: "#475569",
  exposedEdge: "#dc2626",
  hoverAdd: "rgba(59, 130, 246, 0.35)",
  hoverAddStroke: "#2563eb",
  hoverRemove: "rgba(239, 68, 68, 0.35)",
  hoverRemoveStroke: "#dc2626",
  dragAdd: "rgba(59, 130, 246, 0.2)",
  dragRemove: "rgba(239, 68, 68, 0.2)",
  dragStrokeAdd: "#2563eb",
  dragStrokeRemove: "#dc2626",
  dimensionsText: "#0f172a",
  dimensionsBox: "rgba(255,255,255,0.9)",
  warningText: "#b91c1c",
};

export function renderDesign(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: RenderOptions,
): void {
  const {
    viewport,
    design,
    hover,
    drag,
    fenderPreview,
    rectanglePreview,
    disconnected,
  } = opts;
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  drawBackground(ctx, width, height);
  drawGrid(ctx, width, height, viewport);
  drawCubes(ctx, viewport, design, opts.cubeImage, opts.cubeImages);
  drawRectangles(ctx, viewport, design, opts.rectangleImages);
  drawFenders(ctx, viewport, design, opts.fenderShortImage, opts.fenderLongImage);
  drawCenterPins(ctx, viewport, design, opts.pinImage);
  drawConnectingPins(ctx, viewport, design, opts.connectingPinImage);
  if (fenderPreview) {
    drawFenderPreview(
      ctx,
      viewport,
      fenderPreview,
      opts.fenderShortImage,
      opts.fenderLongImage,
    );
  }
  if (rectanglePreview) {
    drawRectanglePreview(ctx, viewport, rectanglePreview, opts.rectangleImages);
  }
  if (drag) drawDragPreview(ctx, viewport, drag);
  if (hover && !drag) drawHover(ctx, viewport, hover);
  drawDimensions(ctx, viewport, design);
  if (disconnected) drawDisconnectedBadge(ctx, width, height);

  ctx.restore();
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, "#059CBB");
  grad.addColorStop(1, "#037a93");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  v: Viewport,
) {
  const s = cellSize(v);
  if (s < 4) return; // don't render a solid mess when zoomed way out

  ctx.lineWidth = 1;
  ctx.strokeStyle = COLOURS.bgLine;

  const startX = ((v.panX % s) + s) % s;
  const startY = ((v.panY % s) + s) % s;

  ctx.beginPath();
  for (let x = startX; x < width; x += s) {
    ctx.moveTo(Math.round(x) + 0.5, 0);
    ctx.lineTo(Math.round(x) + 0.5, height);
  }
  for (let y = startY; y < height; y += s) {
    ctx.moveTo(0, Math.round(y) + 0.5);
    ctx.lineTo(width, Math.round(y) + 0.5);
  }
  ctx.stroke();

  // Origin axes (grid 0,0 lines) — subtle marker so orientation is obvious.
  ctx.strokeStyle = COLOURS.bgAxis;
  ctx.beginPath();
  const originX = Math.round(v.panX) + 0.5;
  const originY = Math.round(v.panY) + 0.5;
  ctx.moveTo(originX, 0);
  ctx.lineTo(originX, height);
  ctx.moveTo(0, originY);
  ctx.lineTo(width, originY);
  ctx.stroke();
}

// Each float PNG has its own body-to-PNG ratio, so each needs its own
// overshoot to make the body exactly fill a grid cell (bodies touch at the
// shared edge; corner lugs overlap at the shared grid corner).
//
// Formula: overshoot = (1 / body_fraction - 1) / 2
//   standard: body ≈ 78% → 0.13
//   v / ramp-v: tuned empirically — 0.13 left visible gaps, 0.19 overlapped
//               too much, so 0.15 is the first attempt in between.
const LUG_OVERSHOOT_BY_TYPE: Record<CubeType, number> = {
  standard: 0.13,
  v: 0.15,
  "ramp-v": 0.15,
};

function drawCubes(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  design: Design,
  defaultImage?: HTMLImageElement | null,
  imagesByType?: Partial<Record<CubeType, HTMLImageElement | null>>,
) {
  const s = cellSize(v);
  const anyImageLoaded =
    !!defaultImage ||
    !!imagesByType?.v ||
    !!imagesByType?.["ramp-v"] ||
    !!imagesByType?.standard;

  if (anyImageLoaded) {
    for (const key of design.cubes) {
      const { x, y } = fromKey(key);
      const type = getCubeType(design, x, y);
      const image = imagesByType?.[type] ?? defaultImage;
      if (!image) continue;
      const overshoot = s * LUG_OVERSHOOT_BY_TYPE[type];
      const drawSize = s + overshoot * 2;
      const px = x * s + v.panX;
      const py = y * s + v.panY;
      ctx.drawImage(
        image,
        Math.round(px - overshoot),
        Math.round(py - overshoot),
        Math.round(drawSize),
        Math.round(drawSize),
      );
    }
    return;
  }

  // Fallback when no image is available yet: solid grey squares with outline.
  ctx.fillStyle = COLOURS.cubeFill;
  ctx.strokeStyle = COLOURS.cubeStroke;
  ctx.lineWidth = 1;
  for (const key of design.cubes) {
    const { x, y } = fromKey(key);
    const px = x * s + v.panX;
    const py = y * s + v.panY;
    ctx.fillRect(px, py, s, s);
    ctx.strokeRect(Math.round(px) + 0.5, Math.round(py) + 0.5, s, s);
  }
}

// Fender depth (perpendicular to the dock edge) as a fraction of cell size.
// Short and long need different depths because their PNGs have different
// native aspect ratios (short 2:1, long 3:1). Tuned by eye so each fender
// looks proportional when drawn at its target width.
const SHORT_FENDER_DEPTH_FRACTION = 0.42;
const LONG_FENDER_DEPTH_FRACTION = 0.55;
// Long fender width — derived from pixel measurements of fender_long.png
// (866×288, GPT-generated rosette-lug version): the two lug-hole centers
// sit at 29.54 % and 70.48 % of PNG width (symmetric around centre),
// i.e. 40.95 % apart. For those lug holes to end up 1 world cell apart
// at the grid corners: drawWidth = 1 / 0.4095 = 2.44 cells.
const LONG_FENDER_WIDTH_FRACTION = 2.44;
// Short fender width — single lug (centered at 50 % of PNG), so any value
// works for alignment. 1.0 keeps adjacent shorts just touching without
// overlap and matches "half of a long" visually.
const SHORT_FENDER_WIDTH_FRACTION = 1.0;
// Fraction from the LUG edge of the PNG to the lug-hole center, measured
// from the alpha channel of each PNG after the recompose pass that put the
// clover-rosette lugs onto both fenders:
//   fender_short.png (1774×887): lug hole center at (0.509, 0.297) of PNG.
//   fender_long.png  (866×288):  lug hole centers at vertical 0.281 of PNG.
// Used to compute the body center so the lug HOLE lands exactly on the
// grid corner (and therefore exactly over the cube's corner-diamond lug).
const SHORT_FENDER_LUG_HOLE_FRACTION = 0.297;
const LONG_FENDER_LUG_HOLE_FRACTION = 0.281;

// Fender is drawn as a rectangle `longDim × shortDim` centered at (cx, cy)
// in screen space, rotated so the PNG's lug side faces the dock.
//   N outward → body above dock, lug at bottom of PNG → rotate π
//   S outward → body below, lug at top of PNG       → no rotation
//   E outward → body right, lug at left of PNG      → rotate -π/2
//   W outward → body left, lug at right of PNG      → rotate +π/2
// longDim always runs along the dock edge, shortDim is perpendicular.
function fenderCenterAndRotation(
  v: Viewport,
  f: { cornerX: number; cornerY: number; outward: Edge; type: FenderType },
): { cx: number; cy: number; longDim: number; shortDim: number; rot: number } {
  const s = cellSize(v);
  const depth =
    s *
    (f.type === "long"
      ? LONG_FENDER_DEPTH_FRACTION
      : SHORT_FENDER_DEPTH_FRACTION);
  const widthCells =
    f.type === "long" ? LONG_FENDER_WIDTH_FRACTION : SHORT_FENDER_WIDTH_FRACTION;
  const longDim = widthCells * s;
  const shortDim = depth;

  // Perpendicular distance from body CENTER to the lug-hole center. Derived
  // from the measured lug-hole fraction in the PNG (distance from lug-side
  // edge). Used below to position the body so the hole lands on the grid
  // corner regardless of PNG proportions.
  const lugHoleFraction =
    f.type === "long"
      ? LONG_FENDER_LUG_HOLE_FRACTION
      : SHORT_FENDER_LUG_HOLE_FRACTION;
  const lugHoleOffset = (0.5 - lugHoleFraction) * shortDim;

  // Along-edge midpoint shift: short has 1 lug centered on the corner (0),
  // long has 2 lugs 1 cell apart centered on the SEAM between two cells (0.5).
  const alongShift = f.type === "long" ? 0.5 : 0;

  const cornerPxX = f.cornerX * s + v.panX;
  const cornerPxY = f.cornerY * s + v.panY;

  switch (f.outward) {
    case "S":
      // Body hangs south of the dock; no rotation needed.
      return {
        cx: cornerPxX + alongShift * s,
        cy: cornerPxY + lugHoleOffset,
        longDim,
        shortDim,
        rot: 0,
      };
    case "N":
      // Body above dock; rotate PNG 180° so lug faces south toward the dock.
      return {
        cx: cornerPxX + alongShift * s,
        cy: cornerPxY - lugHoleOffset,
        longDim,
        shortDim,
        rot: Math.PI,
      };
    case "E":
      // Body east of dock; rotate -90° so PNG top (lug) becomes the left
      // (facing the dock).
      return {
        cx: cornerPxX + lugHoleOffset,
        cy: cornerPxY + alongShift * s,
        longDim,
        shortDim,
        rot: -Math.PI / 2,
      };
    case "W":
      // Body west of dock; rotate +90°.
      return {
        cx: cornerPxX - lugHoleOffset,
        cy: cornerPxY + alongShift * s,
        longDim,
        shortDim,
        rot: Math.PI / 2,
      };
  }
}

function drawFenders(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  design: Design,
  shortImg?: HTMLImageElement | null,
  longImg?: HTMLImageElement | null,
) {
  for (const f of design.fenders) {
    const img = f.type === "long" ? longImg : shortImg;
    if (!img) continue;
    const { cx, cy, longDim, shortDim, rot } = fenderCenterAndRotation(v, f);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.drawImage(img, -longDim / 2, -shortDim / 2, longDim, shortDim);
    ctx.restore();
  }
}

function drawFenderPreview(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  preview: { cornerX: number; cornerY: number; outward: Edge; type: FenderType },
  shortImg?: HTMLImageElement | null,
  longImg?: HTMLImageElement | null,
) {
  const img = preview.type === "long" ? longImg : shortImg;
  if (!img) return;
  const f: Fender = {
    id: "preview",
    type: preview.type,
    cornerX: preview.cornerX,
    cornerY: preview.cornerY,
    outward: preview.outward,
  };
  const { cx, cy, longDim, shortDim, rot } = fenderCenterAndRotation(v, f);
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.translate(cx, cy);
  ctx.rotate(rot);
  ctx.drawImage(img, -longDim / 2, -shortDim / 2, longDim, shortDim);
  ctx.restore();
}

// Rectangle overshoot — same reasoning as LUG_OVERSHOOT_BY_TYPE for cubes:
// the PNG body ends somewhere inside the PNG; we scale out so the body fills
// the 2-cell footprint and neighbour corner lugs overlap. These are first
// guesses based on the PNG dimensions — tune empirically from screenshots.
const RECT_OVERSHOOT_BY_TYPE: Record<RectType, number> = {
  u: 0.13,
  "low-u-roller": 0.13,
  "high-u": 0.13,
};

// Draw one rectangle by scaling the PNG across its two-cell footprint. The
// PNG is always drawn in its native "horizontal" orientation (long axis =
// x axis). For `vertical` rectangles we rotate 90° around the center of the
// 2-cell bounding box.
function drawOneRectangle(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  r: Rectangle,
  image: HTMLImageElement,
  alpha = 1,
) {
  const s = cellSize(v);
  const overshoot = s * RECT_OVERSHOOT_BY_TYPE[r.type];
  // Footprint in world cells: 2×1 for horizontal, 1×2 for vertical.
  const wCells = r.orientation === "horizontal" ? 2 : 1;
  const hCells = r.orientation === "horizontal" ? 1 : 2;
  const footW = wCells * s + overshoot * 2;
  const footH = hCells * s + overshoot * 2;
  // Center of the footprint in world coords, then to screen.
  const cx = (r.x + wCells / 2) * s + v.panX;
  const cy = (r.y + hCells / 2) * s + v.panY;

  ctx.save();
  if (alpha !== 1) ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  // PNG is authored horizontal (lugs on top edge) — for vertical we rotate
  // 90° CW so the long axis runs down the y axis.
  if (r.orientation === "vertical") {
    ctx.rotate(Math.PI / 2);
    // After rotation, swap width/height for drawImage.
    ctx.drawImage(image, -footH / 2, -footW / 2, footH, footW);
  } else {
    ctx.drawImage(image, -footW / 2, -footH / 2, footW, footH);
  }
  ctx.restore();
}

function drawRectangles(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  design: Design,
  images?: Partial<Record<RectType, HTMLImageElement | null>>,
) {
  if (!images) return;
  for (const r of design.rectangles) {
    const img = images[r.type];
    if (!img) continue;
    drawOneRectangle(ctx, v, r, img);
  }
}

function drawRectanglePreview(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  preview: NonNullable<RenderOptions["rectanglePreview"]>,
  images?: Partial<Record<RectType, HTMLImageElement | null>>,
) {
  const img = images?.[preview.type];
  const s = cellSize(v);
  const wCells = preview.orientation === "horizontal" ? 2 : 1;
  const hCells = preview.orientation === "horizontal" ? 1 : 2;

  // Validity tint: red when the spot is blocked, dim-white when OK.
  if (!preview.valid) {
    ctx.save();
    ctx.fillStyle = "rgba(239, 68, 68, 0.35)";
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2;
    const px = preview.x * s + v.panX;
    const py = preview.y * s + v.panY;
    ctx.fillRect(px, py, wCells * s, hCells * s);
    ctx.strokeRect(Math.round(px) + 0.5, Math.round(py) + 0.5, wCells * s, hCells * s);
    ctx.restore();
    return;
  }
  if (img) {
    drawOneRectangle(
      ctx,
      v,
      {
        id: "preview",
        type: preview.type,
        x: preview.x,
        y: preview.y,
        orientation: preview.orientation,
      },
      img,
      0.55,
    );
  }
}

function drawCenterPins(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  design: Design,
  image?: HTMLImageElement | null,
) {
  if (!image) return;
  const s = cellSize(v);
  const size = s * PIN_SIZE_FRACTION;
  const half = size / 2;
  const junctions = getFourWayIntersections(design);
  for (const { gx, gy } of junctions) {
    const cx = gx * s + v.panX;
    const cy = gy * s + v.panY;
    ctx.drawImage(
      image,
      Math.round(cx - half),
      Math.round(cy - half),
      Math.round(size),
      Math.round(size),
    );
  }
}

// Connecting pin fits through the fender-lug hole and into the float's
// corner-lug underneath. Drawn at each grid corner where a fender has a
// lug — short fenders have 1, long fenders have 2. Sized a touch smaller
// than the center pin (that one covers 4 lugs; this one covers 2).
const CONNECTING_PIN_SIZE_FRACTION = 0.2;

function drawConnectingPins(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  design: Design,
  image?: HTMLImageElement | null,
) {
  if (!image) return;
  const s = cellSize(v);
  const size = s * CONNECTING_PIN_SIZE_FRACTION;
  const half = size / 2;
  // Dedup in case two fenders ever share a lug slot (shouldn't happen —
  // overlap prevention blocks it — but cheap safety).
  const seen = new Set<string>();
  for (const f of design.fenders) {
    for (const slot of fenderLugSlots(f)) {
      const key = `${slot.x},${slot.y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const cx = slot.x * s + v.panX;
      const cy = slot.y * s + v.panY;
      ctx.drawImage(
        image,
        Math.round(cx - half),
        Math.round(cy - half),
        Math.round(size),
        Math.round(size),
      );
    }
  }
}

function drawExposedEdges(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  edges: ExposedEdges,
) {
  const s = cellSize(v);
  ctx.strokeStyle = COLOURS.exposedEdge;
  ctx.lineWidth = Math.max(2, s * 0.08);
  ctx.beginPath();
  for (const key in edges) {
    const { x, y } = fromKey(key as `${number},${number}`);
    const px = x * s + v.panX;
    const py = y * s + v.panY;
    for (const edge of edges[key as `${number},${number}`]) {
      switch (edge) {
        case "N":
          ctx.moveTo(px, py);
          ctx.lineTo(px + s, py);
          break;
        case "E":
          ctx.moveTo(px + s, py);
          ctx.lineTo(px + s, py + s);
          break;
        case "S":
          ctx.moveTo(px, py + s);
          ctx.lineTo(px + s, py + s);
          break;
        case "W":
          ctx.moveTo(px, py);
          ctx.lineTo(px, py + s);
          break;
      }
    }
  }
  ctx.stroke();
}

function drawHover(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  hover: NonNullable<RenderOptions["hover"]>,
) {
  const s = cellSize(v);
  const px = hover.x * s + v.panX;
  const py = hover.y * s + v.panY;
  ctx.fillStyle =
    hover.mode === "add" ? COLOURS.hoverAdd : COLOURS.hoverRemove;
  ctx.strokeStyle =
    hover.mode === "add" ? COLOURS.hoverAddStroke : COLOURS.hoverRemoveStroke;
  ctx.lineWidth = 2;
  ctx.fillRect(px, py, s, s);
  ctx.strokeRect(Math.round(px) + 0.5, Math.round(py) + 0.5, s, s);
}

function drawDragPreview(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  drag: NonNullable<RenderOptions["drag"]>,
) {
  const s = cellSize(v);
  const x1 = Math.min(drag.from.x, drag.to.x);
  const y1 = Math.min(drag.from.y, drag.to.y);
  const x2 = Math.max(drag.from.x, drag.to.x);
  const y2 = Math.max(drag.from.y, drag.to.y);
  const px = x1 * s + v.panX;
  const py = y1 * s + v.panY;
  const w = (x2 - x1 + 1) * s;
  const h = (y2 - y1 + 1) * s;
  ctx.fillStyle = drag.mode === "add" ? COLOURS.dragAdd : COLOURS.dragRemove;
  ctx.strokeStyle =
    drag.mode === "add" ? COLOURS.dragStrokeAdd : COLOURS.dragStrokeRemove;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.fillRect(px, py, w, h);
  ctx.strokeRect(Math.round(px) + 0.5, Math.round(py) + 0.5, w, h);
  ctx.setLineDash([]);
}

function drawDimensions(
  ctx: CanvasRenderingContext2D,
  v: Viewport,
  design: Design,
) {
  const b = getBounds(design);
  const d = getDimensions(design);
  if (!b || !d) return;
  const s = cellSize(v);
  const px = b.minX * s + v.panX;
  const py = b.minY * s + v.panY;
  const w = b.width * s;
  const h = b.height * s;

  ctx.font = "12px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLOURS.dimensionsText;

  const labelW = `${d.widthMm} mm (${d.widthM.toFixed(2)} m)`;
  const labelH = `${d.heightMm} mm (${d.heightM.toFixed(2)} m)`;

  drawLabel(ctx, labelW, px + w / 2, py - 14, "center");
  drawLabel(ctx, labelH, px - 14, py + h / 2, "right");
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
) {
  ctx.textAlign = align;
  const metrics = ctx.measureText(text);
  const padX = 6;
  const padY = 3;
  const w = metrics.width + padX * 2;
  const h = 18;
  let boxX = x - padX;
  if (align === "center") boxX = x - w / 2;
  if (align === "right") boxX = x - w + padX;
  ctx.fillStyle = COLOURS.dimensionsBox;
  ctx.fillRect(boxX, y - h / 2, w, h);
  ctx.fillStyle = COLOURS.dimensionsText;
  ctx.fillText(text, x, y);
}

function drawDisconnectedBadge(
  ctx: CanvasRenderingContext2D,
  width: number,
  _height: number,
) {
  const text = "⚠ Design has disconnected sections";
  ctx.font = "600 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const metrics = ctx.measureText(text);
  const w = metrics.width + 24;
  const h = 28;
  const x = width / 2 - w / 2;
  const y = 12;
  ctx.fillStyle = "rgba(254, 226, 226, 0.95)";
  ctx.strokeStyle = COLOURS.warningText;
  ctx.lineWidth = 1;
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  ctx.fillStyle = COLOURS.warningText;
  ctx.fillText(text, width / 2, y + 8);
}
