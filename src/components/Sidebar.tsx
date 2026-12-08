"use client";

import { memo, useState } from "react";
import type { PlacementTool } from "./DockCanvas";

type CategoryId =
  | "floats"
  | "fenders"
  | "accessories"
  | "connectors"
  | "watercraft";

type SidebarItem = {
  id: string;
  name: string;
  image: string;
  tool: PlacementTool;
};

type Category = {
  id: CategoryId;
  label: string;
  enabled: boolean;
  items: SidebarItem[];
};

const CATEGORIES: Category[] = [
  {
    id: "floats",
    label: "Floats",
    enabled: true,
    items: [
      {
        id: "float-standard",
        name: "Standard float",
        image: "/assets/square_float.png",
        tool: { kind: "place-float", floatType: "standard" },
      },
      {
        id: "float-v",
        name: "V float",
        image: "/assets/float_v.png",
        tool: { kind: "place-float", floatType: "v" },
      },
      {
        id: "float-ramp-v",
        name: "Ramp V float",
        image: "/assets/float_ramp_v.png",
        tool: { kind: "place-float", floatType: "ramp-v" },
      },
      {
        id: "float-u",
        name: "U float",
        image: "/assets/float_u.png",
        tool: { kind: "place-rectangle", rectType: "u", orientation: "horizontal" },
      },
      {
        id: "float-low-u-roller",
        name: "Low U float (with roller)",
        image: "/assets/float_low_u_roller.png",
        tool: {
          kind: "place-rectangle",
          rectType: "low-u-roller",
          orientation: "horizontal",
        },
      },
      {
        id: "float-high-u",
        name: "High U float",
        image: "/assets/float_high_u.png",
        tool: {
          kind: "place-rectangle",
          rectType: "high-u",
          orientation: "horizontal",
        },
      },
    ],
  },
  {
    id: "fenders",
    label: "Fenders",
    enabled: true,
    items: [
      {
        id: "fender-short",
        name: "Fender",
        image: "/assets/fender_short.png",
        tool: { kind: "place-fender", fenderType: "short" },
      },
      {
        id: "fender-long",
        name: "Double fender",
        image: "/assets/fender_long.png",
        tool: { kind: "place-fender", fenderType: "long" },
      },
    ],
  },
  { id: "accessories", label: "Accessories", enabled: false, items: [] },
  {
    id: "connectors",
    label: "Connectors",
    enabled: true,
    items: [
      {
        id: "connecting-pin",
        name: "Connecting pin",
        image: "/assets/connecting_pin.png",
        // Not placeable yet — tool still exists as a stub so selection works
        // visually. Hook up real placement once the data model supports pins.
        tool: { kind: "place-connector", connectorType: "connecting-pin" },
      },
    ],
  },
  { id: "watercraft", label: "Watercraft", enabled: false, items: [] },
];

type Props = {
  tool: PlacementTool;
  onToolChange: (t: PlacementTool) => void;
};

// Memoised so unrelated DockBuilder renders (hover state, 3D toggle, etc.)
// don't walk the sidebar's item tree. Only re-renders when `tool` changes
// (to update the selected-ring) or when the user clicks a tab (local state).
function SidebarImpl({ tool, onToolChange }: Props) {
  const [activeCategory, setActiveCategory] = useState<CategoryId>("floats");
  const current = CATEGORIES.find((c) => c.id === activeCategory) ?? CATEGORIES[0];

  return (
    <aside className="flex h-full w-56 flex-col border-r border-slate-200 bg-white text-sm">
      <nav className="flex flex-col gap-0.5 border-b border-slate-200 p-2">
        {CATEGORIES.map((c) => {
          const active = c.id === activeCategory;
          return (
            <button
              key={c.id}
              disabled={!c.enabled}
              onClick={() => c.enabled && setActiveCategory(c.id)}
              className={[
                "rounded px-3 py-1.5 text-left text-sm font-medium transition",
                c.enabled
                  ? active
                    ? "bg-slate-900 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                  : "text-slate-400 cursor-not-allowed",
              ].join(" ")}
              title={c.enabled ? undefined : "Coming soon"}
            >
              {c.label}
              {!c.enabled && (
                <span className="ml-1 text-[10px] uppercase tracking-wide text-slate-400">
                  soon
                </span>
              )}
            </button>
          );
        })}
      </nav>
      {/* Reserve min-height so the item area never shrinks below one card.
          This stops the main grid from reflowing when the user switches to a
          category with fewer items, which was blanking the canvas. */}
      <div className="flex-1 overflow-auto p-2" style={{ minHeight: 320 }}>
        {current.items.length === 0 ? (
          <p className="px-2 py-4 text-xs text-slate-400">
            No items in this category yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {current.items.map((item) => (
              <li key={item.id}>
                <ItemCard
                  item={item}
                  selected={isSameTool(tool, item.tool)}
                  onClick={() => onToolChange(item.tool)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}

function ItemCard({
  item,
  selected,
  onClick,
}: {
  item: SidebarItem;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={[
        "flex w-full items-center gap-3 rounded-lg border p-2 text-left transition",
        selected
          ? "border-cyan-600 bg-cyan-50 ring-2 ring-cyan-500/40"
          : "border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50",
      ].join(" ")}
    >
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded bg-slate-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={item.image}
          alt={item.name}
          className="max-h-full max-w-full object-contain"
        />
      </div>
      <span className="text-sm font-medium text-slate-800">{item.name}</span>
    </button>
  );
}

function isSameTool(a: PlacementTool, b: PlacementTool): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "place-fender" && b.kind === "place-fender") {
    return a.fenderType === b.fenderType;
  }
  if (a.kind === "place-float" && b.kind === "place-float") {
    return a.floatType === b.floatType;
  }
  // Orientation is user-toggled with the R key, so match on type only —
  // selecting the same rectangle item shouldn't toggle on its own.
  if (a.kind === "place-rectangle" && b.kind === "place-rectangle") {
    return a.rectType === b.rectType;
  }
  if (a.kind === "place-connector" && b.kind === "place-connector") {
    return a.connectorType === b.connectorType;
  }
  return true;
}

export const Sidebar = memo(SidebarImpl);
