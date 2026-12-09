"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { UseDesignReturn } from "@/lib/hooks/useDesign";
import { renderDesign } from "@/lib/canvas/renderDesign";
import { cellSize } from "@/lib/canvas/viewport";
import {
  DEFAULT_VIEWPORT,
  screenToGrid,
  zoomAt,
  type Viewport,
} from "@/lib/canvas/viewport";
import { findFenderNear, findSnapTarget } from "@/lib/dock/fenders";
import {
  canPlaceRectangle,
  findRectangleAtCell,
} from "@/lib/dock/rectangles";
import type {
  CubeType,
  Edge,
  FenderType,
  RectOrientation,
  RectType,
} from "@/lib/dock/types";

const PAN_THRESHOLD_PX = 3;

// What the next left-click will do. Floats can be click-dragged over a range;
// fenders snap to the nearest exposed outer edge; rectangles place a 2-cell
// U-float at the cursor cell (R rotates orientation); connectors (pins) are
// not placeable yet — the tool kind exists so the sidebar selection works
// visually until we wire up the data model. Remove deletes whatever is
// under the cursor.
export type ConnectorType = "connecting-pin";
export type PlacementTool =
  | { kind: "place-float"; floatType: CubeType }
  | { kind: "place-fender"; fenderType: FenderType }
  | { kind: "place-rectangle"; rectType: RectType; orientation: RectOrientation }
  | { kind: "place-connector"; connectorType: ConnectorType }
  | { kind: "remove" };

type DragMode = "add" | "remove";

type Props = {
  api: UseDesignReturn;
  tool: PlacementTool;
  onToolChange: (t: PlacementTool) => void;
};

type DragState = {
  startGrid: { x: number; y: number };
  currentGrid: { x: number; y: number };
  mode: DragMode;
  moved: boolean;
};

type PanState = {
  startX: number;
  startY: number;
  originalPan: { panX: number; panY: number };
  moved: boolean;
  // If set, this pan gesture started from a right-click: releasing without
  // moving beyond the threshold removes the cube at this grid coordinate.
  pendingRemoveGrid: { x: number; y: number } | null;
};

// Wrapped in React.memo below so sidebar tab clicks (which only re-render the
// Sidebar via its local activeCategory state) never re-render the canvas.
// Also prevents the canvas from re-rendering when other parts of the tree
// (toolbar, info-panel) update — the canvas has a large draw effect we want
// to keep stable.
function DockCanvasImpl({ api, tool, onToolChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState<Viewport>(() => ({
    ...DEFAULT_VIEWPORT,
    panX: 200,
    panY: 200,
  }));
  const [hover, setHover] = useState<{
    x: number;
    y: number;
    mode: DragMode;
  } | null>(null);
  const [fenderSnap, setFenderSnap] = useState<{
    cornerX: number;
    cornerY: number;
    outward: Edge;
    type: FenderType;
  } | null>(null);
  const [rectPreview, setRectPreview] = useState<{
    x: number;
    y: number;
    orientation: RectOrientation;
    type: RectType;
    valid: boolean;
  } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [pan, setPan] = useState<PanState | null>(null);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [cubeImage, setCubeImage] = useState<HTMLImageElement | null>(null);
  const [vImage, setVImage] = useState<HTMLImageElement | null>(null);
  const [rampVImage, setRampVImage] = useState<HTMLImageElement | null>(null);
  const [uImage, setUImage] = useState<HTMLImageElement | null>(null);
  const [lowURollerImage, setLowURollerImage] = useState<HTMLImageElement | null>(null);
  const [highUImage, setHighUImage] = useState<HTMLImageElement | null>(null);
  const [pinImage, setPinImage] = useState<HTMLImageElement | null>(null);
  const [connectingPinImage, setConnectingPinImage] = useState<HTMLImageElement | null>(null);
  const [fenderShortImage, setFenderShortImage] = useState<HTMLImageElement | null>(null);
  const [fenderLongImage, setFenderLongImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/square_float.png";
    img.onload = () => setCubeImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/float_v.png";
    img.onload = () => setVImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/float_ramp_v.png";
    img.onload = () => setRampVImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/float_u.png";
    img.onload = () => setUImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/float_low_u_roller.png";
    img.onload = () => setLowURollerImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/float_high_u.png";
    img.onload = () => setHighUImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/center_pin.png";
    img.onload = () => setPinImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/connecting_pin.png";
    img.onload = () => setConnectingPinImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/fender_short.png";
    img.onload = () => setFenderShortImage(img);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = "/assets/fender_long.png";
    img.onload = () => setFenderLongImage(img);
  }, []);

  // Reset previews whenever the user switches tool kind.
  useEffect(() => {
    if (tool.kind !== "place-fender") setFenderSnap(null);
    if (tool.kind !== "place-rectangle") setRectPreview(null);
  }, [tool]);

  const disconnected = api.issues.some((i) => i.code === "disconnected");

  // Resize the canvas to match its container, honouring devicePixelRatio.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const { clientWidth, clientHeight } = wrapper;
      canvas.width = Math.round(clientWidth * dpr);
      canvas.height = Math.round(clientHeight * dpr);
      canvas.style.width = `${clientWidth}px`;
      canvas.style.height = `${clientHeight}px`;
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  // Draw whenever anything relevant changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    renderDesign(ctx, wrapper.clientWidth, wrapper.clientHeight, {
      viewport,
      design: api.design,
      exposedEdges: api.exposedEdges,
      hover,
      drag: drag
        ? { from: drag.startGrid, to: drag.currentGrid, mode: drag.mode }
        : null,
      fenderPreview: fenderSnap,
      rectanglePreview: rectPreview,
      disconnected,
      cubeImage,
      cubeImages: {
        standard: cubeImage,
        v: vImage,
        "ramp-v": rampVImage,
      },
      rectangleImages: {
        u: uImage,
        "low-u-roller": lowURollerImage,
        "high-u": highUImage,
      },
      pinImage,
      connectingPinImage,
      fenderShortImage,
      fenderLongImage,
    });
  }, [
    viewport,
    api.design,
    api.exposedEdges,
    hover,
    drag,
    fenderSnap,
    rectPreview,
    disconnected,
    cubeImage,
    vImage,
    rampVImage,
    uImage,
    lowURollerImage,
    highUImage,
    pinImage,
    connectingPinImage,
    fenderShortImage,
    fenderLongImage,
  ]);

  // Space-bar toggles pan mode.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const target = document.body;
    const isEditable = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || el.isContentEditable;
    };
    const down = (e: KeyboardEvent) => {
      if (e.code === "Space" && !isEditable(e.target)) {
        e.preventDefault();
        setSpaceHeld(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpaceHeld(false);
    };
    target.addEventListener("keydown", down);
    target.addEventListener("keyup", up);
    return () => {
      target.removeEventListener("keydown", down);
      target.removeEventListener("keyup", up);
    };
  }, []);

  // R rotates a place-rectangle tool between horizontal and vertical.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isEditable = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || el.isContentEditable;
    };
    const handler = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "r" || isEditable(e.target)) return;
      if (tool.kind !== "place-rectangle") return;
      e.preventDefault();
      onToolChange({
        ...tool,
        orientation: tool.orientation === "horizontal" ? "vertical" : "horizontal",
      });
    };
    document.body.addEventListener("keydown", handler);
    return () => document.body.removeEventListener("keydown", handler);
  }, [tool, onToolChange]);

  const getLocal = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }, []);

  // Fractional grid coords for snap math (floor() loses sub-cell precision
  // which is exactly what fender snap needs).
  const screenToGridFraction = useCallback(
    (sx: number, sy: number) => {
      const s = cellSize(viewport);
      return {
        gx: (sx - viewport.panX) / s,
        gy: (sy - viewport.panY) / s,
      };
    },
    [viewport],
  );

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const local = getLocal(e);
      e.currentTarget.setPointerCapture(e.pointerId);

      // Pan gesture: space+drag, middle mouse, or right-click drag.
      // Right-click without moving still removes that cube/fender on release.
      const isRightClick = e.button === 2;
      if (spaceHeld || e.button === 1 || isRightClick) {
        const grid = screenToGrid(viewport, local.x, local.y);
        setPan({
          startX: local.x,
          startY: local.y,
          originalPan: { panX: viewport.panX, panY: viewport.panY },
          moved: false,
          pendingRemoveGrid: isRightClick ? grid : null,
        });
        return;
      }

      // Left-click on a fender tool: place at current snap and exit — no drag.
      if (tool.kind === "place-fender") {
        if (fenderSnap) {
          api.addFender(
            tool.fenderType,
            fenderSnap.cornerX,
            fenderSnap.cornerY,
            fenderSnap.outward,
          );
        }
        return;
      }

      // Left-click on a rectangle tool: place at the cursor cell if valid.
      if (tool.kind === "place-rectangle") {
        const grid = screenToGrid(viewport, local.x, local.y);
        if (
          canPlaceRectangle(
            api.design,
            tool.rectType,
            grid.x,
            grid.y,
            tool.orientation,
          )
        ) {
          api.addRectangle(tool.rectType, grid.x, grid.y, tool.orientation);
        }
        return;
      }

      // Left-click for place-float / remove: start a drag over cells.
      const grid = screenToGrid(viewport, local.x, local.y);
      const dragMode: DragMode = tool.kind === "remove" ? "remove" : "add";
      setDrag({
        startGrid: grid,
        currentGrid: grid,
        mode: dragMode,
        moved: false,
      });
    },
    [api, fenderSnap, getLocal, spaceHeld, tool, viewport],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const local = getLocal(e);
      if (pan) {
        const dx = local.x - pan.startX;
        const dy = local.y - pan.startY;
        setViewport((v) => ({
          ...v,
          panX: pan.originalPan.panX + dx,
          panY: pan.originalPan.panY + dy,
        }));
        if (!pan.moved && Math.hypot(dx, dy) > PAN_THRESHOLD_PX) {
          setPan((p) => (p ? { ...p, moved: true } : null));
        }
        return;
      }
      if (drag) {
        const grid = screenToGrid(viewport, local.x, local.y);
        setDrag((d) =>
          d
            ? {
                ...d,
                currentGrid: grid,
                moved:
                  d.moved ||
                  grid.x !== d.startGrid.x ||
                  grid.y !== d.startGrid.y,
              }
            : null,
        );
        return;
      }
      if (spaceHeld) {
        setHover(null);
        setFenderSnap(null);
        return;
      }
      if (tool.kind === "place-fender") {
        const { gx, gy } = screenToGridFraction(local.x, local.y);
        const hit = findSnapTarget(api.design, gx, gy, tool.fenderType);
        setFenderSnap(hit ? { ...hit, type: tool.fenderType } : null);
        setHover(null);
        return;
      }
      if (tool.kind === "place-rectangle") {
        const grid = screenToGrid(viewport, local.x, local.y);
        const valid = canPlaceRectangle(
          api.design,
          tool.rectType,
          grid.x,
          grid.y,
          tool.orientation,
        );
        setRectPreview({
          x: grid.x,
          y: grid.y,
          orientation: tool.orientation,
          type: tool.rectType,
          valid,
        });
        setHover(null);
        return;
      }
      const grid = screenToGrid(viewport, local.x, local.y);
      const hoverMode: DragMode = tool.kind === "remove" ? "remove" : "add";
      setHover({ x: grid.x, y: grid.y, mode: hoverMode });
    },
    [api.design, drag, getLocal, pan, screenToGridFraction, spaceHeld, tool, viewport],
  );

  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (pan) {
        // Right-click with no movement removes a fender under the cursor
        // first, falling back to removing the cube at that cell.
        if (pan.pendingRemoveGrid && !pan.moved) {
          const grid = pan.pendingRemoveGrid;
          const { gx, gy } = screenToGridFraction(pan.startX, pan.startY);
          // Priority: fender > rectangle > cube at that cell.
          const existingFender = findFenderNear(api.design, gx, gy, 0.5);
          if (existingFender) {
            api.removeFender(existingFender.id);
          } else {
            const existingRect = findRectangleAtCell(api.design, grid.x, grid.y);
            if (existingRect) {
              api.removeRectangle(existingRect.id);
            } else {
              api.removeCube(grid.x, grid.y);
            }
          }
        }
        setPan(null);
        return;
      }
      if (drag) {
        const { startGrid, currentGrid, mode, moved } = drag;
        const floatType =
          tool.kind === "place-float" ? tool.floatType : "standard";
        if (!moved) {
          if (mode === "add") api.addCube(startGrid.x, startGrid.y, floatType);
          else api.removeCube(startGrid.x, startGrid.y);
        } else if (mode === "add") {
          api.addRange(startGrid, currentGrid, floatType);
        } else {
          api.removeRange(startGrid, currentGrid);
        }
        setDrag(null);
      }
    },
    [api, drag, pan, screenToGridFraction, tool],
  );

  const onPointerLeave = useCallback(() => {
    setHover(null);
    setFenderSnap(null);
    setRectPreview(null);
  }, []);

  // Native, non-passive wheel listener — React's synthetic onWheel is passive
  // in React 19, which means preventDefault() is ignored and the page scrolls
  // behind the canvas. Attach directly so we can suppress the browser default.
  //
  // Gesture routing (Figma/Miro convention):
  //   ctrlKey ......... pinch on touchpad OR Ctrl+wheel → zoom
  //   deltaX != 0 OR
  //   pixel-mode small
  //   deltaY .......... two-finger touchpad drag → pan
  //   otherwise ....... mouse wheel → zoom
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const localX = e.clientX - rect.left;
      const localY = e.clientY - rect.top;

      if (e.ctrlKey) {
        const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
        setViewport((v) => zoomAt(v, localX, localY, factor));
        return;
      }

      const looksLikeTouchpad =
        e.deltaX !== 0 || (e.deltaMode === 0 && Math.abs(e.deltaY) < 50);
      if (looksLikeTouchpad) {
        setViewport((v) => ({
          ...v,
          panX: v.panX - e.deltaX,
          panY: v.panY - e.deltaY,
        }));
        return;
      }

      const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
      setViewport((v) => zoomAt(v, localX, localY, factor));
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, []);

  const onContextMenu = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
  }, []);

  const cursor =
    (pan && pan.moved) || spaceHeld
      ? "grabbing"
      : tool.kind === "place-float"
        ? "crosshair"
        : tool.kind === "place-fender"
          ? "copy"
          : "cell";

  return (
    <div
      ref={wrapperRef}
      className="relative h-full w-full overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={onPointerLeave}
        onPointerCancel={onPointerUp}
        onContextMenu={onContextMenu}
        style={{ cursor, touchAction: "none" }}
      />
    </div>
  );
}

export const DockCanvas = memo(DockCanvasImpl);
