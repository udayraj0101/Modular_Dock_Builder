import { z } from "zod";
import type { CubeKey, Design, Fender } from "./types";

const cubeKeySchema = z
  .string()
  .regex(/^-?\d+,-?\d+$/, "Cube key must be `x,y` integer pair");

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
  // Optional for backwards compat with designs saved before fenders existed.
  fenders: z.array(fenderSchema).optional(),
});

function normalize(parsed: z.infer<typeof designSchema>): Design {
  return {
    version: parsed.version,
    meta: parsed.meta,
    cubes: parsed.cubes as CubeKey[],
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
