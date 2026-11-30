import { z } from "zod";
import type { CubeKey, CubeType, Design, Fender, Rectangle } from "./types";

const cubeKeySchema = z
  .string()
  .regex(/^-?\d+,-?\d+$/, "Cube key must be `x,y` integer pair");

const cubeTypeSchema = z.enum(["standard", "v", "ramp-v"]);

const fenderSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["short", "long"]),
  cornerX: z.number().int(),
  cornerY: z.number().int(),
  outward: z.enum(["N", "E", "S", "W"]),
});

const rectangleSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["u", "low-u-roller", "high-u"]),
  x: z.number().int(),
  y: z.number().int(),
  orientation: z.enum(["horizontal", "vertical"]),
});

export const designSchema = z.object({
  version: z.literal(1),
  meta: z.object({
    id: z.string().min(1),
    name: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
  cubes: z.array(cubeKeySchema),
  // All optional for back-compat: designs saved before these fields existed
  // parse cleanly and default to empty / all-standard.
  cubeTypes: z.record(cubeKeySchema, cubeTypeSchema).optional(),
  rectangles: z.array(rectangleSchema).optional(),
  fenders: z.array(fenderSchema).optional(),
});

function normalize(parsed: z.infer<typeof designSchema>): Design {
  return {
    version: parsed.version,
    meta: parsed.meta,
    cubes: parsed.cubes as CubeKey[],
    cubeTypes: (parsed.cubeTypes ?? {}) as Partial<Record<CubeKey, CubeType>>,
    rectangles: (parsed.rectangles ?? []) as Rectangle[],
    fenders: (parsed.fenders ?? []) as Fender[],
  };
}

export function parseDesign(input: unknown): Design {
  return normalize(designSchema.parse(input));
}

export function safeParseDesign(
  input: unknown,
):
  | { ok: true; design: Design }
  | { ok: false; error: z.ZodError } {
  const result = designSchema.safeParse(input);
  if (result.success) return { ok: true, design: normalize(result.data) };
  return { ok: false, error: result.error };
}
