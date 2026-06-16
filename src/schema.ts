import { z } from "zod";

const vector3Schema = z
  .array(z.number())
  .length(3)
  .transform((value) => value as [number, number, number]);

const colorSchema = z
  .array(z.number().min(0).max(1))
  .min(3)
  .max(4)
  .transform((value) => value as [number, number, number] | [number, number, number, number]);

const transformSchema = z
  .object({
    translation: vector3Schema.optional(),
    rotation: vector3Schema.optional(),
    scale: vector3Schema.optional()
  })
  .strict();

const materialSchema = z
  .object({
    name: z.string().min(1).optional(),
    color: colorSchema.optional(),
    transparency: z.number().min(0).max(1).optional()
  })
  .strict();

const baseOperationSchema = z.object({
  op: z.enum(["add", "update", "delete"]),
  id: z.string().min(1)
});

const addOperationSchema = baseOperationSchema.extend({
  op: z.literal("add"),
  kind: z.enum([
    "cube",
    "sphere",
    "cylinder",
    "cone",
    "plane",
    "group",
    "locator",
    "camera",
    "pointLight",
    "directionalLight",
    "spotLight",
    "asset"
  ]),
  name: z.string().min(1).optional(),
  transform: transformSchema.optional(),
  material: materialSchema.optional(),
  assetPath: z.string().min(1).optional(),
  parentId: z.string().min(1).optional()
});

const updateOperationSchema = baseOperationSchema.extend({
  op: z.literal("update"),
  name: z.string().min(1).optional(),
  transform: transformSchema.optional(),
  material: materialSchema.optional(),
  parentId: z.string().min(1).optional()
});

const deleteOperationSchema = baseOperationSchema.extend({
  op: z.literal("delete")
});

export const sceneOperationSchema = z.discriminatedUnion("op", [
  addOperationSchema,
  updateOperationSchema,
  deleteOperationSchema
]);

export const scenePlanSchema = z
  .object({
    rootName: z.string().min(1).default("Maya_MCP_Root"),
    operations: z.array(sceneOperationSchema).min(1),
    activeCameraId: z.string().min(1).optional()
  })
  .strict();

export const applyScenePlanArgsSchema = z
  .object({
    outputDir: z.string().min(1, "outputDir is required"),
    plan: scenePlanSchema
  })
  .strict();

export const captureViewArgsSchema = z
  .object({
    outputPath: z.string().min(1, "outputPath is required"),
    width: z.number().int().min(64).max(8192).default(1280),
    height: z.number().int().min(64).max(8192).default(720)
  })
  .strict();

export const pathArgsSchema = z
  .object({
    path: z.string().min(1, "path is required")
  })
  .strict();

export const importAssetArgsSchema = z
  .object({
    path: z.string().min(1, "path is required"),
    namespace: z.string().min(1).optional(),
    parentId: z.string().min(1).optional()
  })
  .strict();

export const rawPythonArgsSchema = z
  .object({
    code: z.string().min(1, "code is required")
  })
  .strict();

export type ScenePlan = z.infer<typeof scenePlanSchema>;
export type ApplyScenePlanArgs = z.infer<typeof applyScenePlanArgsSchema>;
export type CaptureViewArgs = z.infer<typeof captureViewArgsSchema>;
export type PathArgs = z.infer<typeof pathArgsSchema>;
export type ImportAssetArgs = z.infer<typeof importAssetArgsSchema>;
export type RawPythonArgs = z.infer<typeof rawPythonArgsSchema>;

export function validateApplyScenePlanArgs(value: unknown): ApplyScenePlanArgs {
  return applyScenePlanArgsSchema.parse(value);
}

export function validateCaptureViewArgs(value: unknown): CaptureViewArgs {
  return captureViewArgsSchema.parse(value);
}

export function validatePathArgs(value: unknown): PathArgs {
  return pathArgsSchema.parse(value);
}

export function validateImportAssetArgs(value: unknown): ImportAssetArgs {
  return importAssetArgsSchema.parse(value);
}

export function validateRawPythonArgs(value: unknown): RawPythonArgs {
  return rawPythonArgsSchema.parse(value);
}

