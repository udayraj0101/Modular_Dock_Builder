import { z } from "zod";
import type { CubeKey, CubeType, Design, Fender } from "./types";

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

export const designSchema = z.object({
  version: z.literal(1),
  meta: z.object({
    id: z.string().min(1),
    name: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
  }),
  cubes: z.array(cubeKeySchema),
  // Both optional for backwards compat: designs saved before these fields
  // existed will parse cleanly and default to empty / all-standard.
  cubeTypes: z.record(cubeKeySchema, cubeTypeSchema).optional(),
  fenders: z.array(fenderSchema).optional(),
});

function normalize(parsed: z.infer<typeof designSchema>): Design {
  return {
    version: parsed.version,
    meta: parsed.meta,
    cubes: parsed.cubes as CubeKey[],
    cubeTypes: (parsed.cubeTypes ?? {}) as Partial<Record<CubeKey, CubeType>>,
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
