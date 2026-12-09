import * as z from "zod/v4";
import { AvatarPresetSchema } from "./avatar.ts";

const BaseModelSchema = z.strictObject({
  id: z.string().min(1),
  /** assets/ からの相対パス。例: avatars/runtime/default-v1.vrm */
  asset: z.string().min(1),
  variantIds: z.array(z.string().min(1)).min(1),
  colorIds: z.array(z.string().min(1)).min(1),
  accessoryIds: z.array(z.string().min(1)),
});

/** どのプリセットの ID がどのアセットに対応するか。assets/avatars/manifest.json の形 */
export const AvatarManifestSchema = z
  .strictObject({
    schemaVersion: z.literal("1.0"),
    baseModels: z.array(BaseModelSchema).min(1),
  })
  .refine(
    (manifest) =>
      new Set(manifest.baseModels.map((model) => model.id)).size ===
      manifest.baseModels.length,
    { message: "baseModels の id が重複している", path: ["baseModels"] },
  );
export type AvatarManifest = z.infer<typeof AvatarManifestSchema>;

/**
 * マニフェストで許可された組み合わせだけを通す AvatarPreset のスキーマを作る。
 *
 * @example
 * const PresetSchema = createAvatarPresetSchema(manifest);
 * const preset = PresetSchema.parse(input);
 */
export const createAvatarPresetSchema = (manifest: AvatarManifest) =>
  AvatarPresetSchema.superRefine((preset, ctx) => {
    const model = manifest.baseModels.find(
      (candidate) => candidate.id === preset.baseModelId,
    );
    if (model === undefined) {
      ctx.addIssue({
        code: "custom",
        input: preset,
        path: ["baseModelId"],
        message: `マニフェストにない baseModelId: ${preset.baseModelId}`,
      });
      return;
    }
    if (!model.variantIds.includes(preset.variantId)) {
      ctx.addIssue({
        code: "custom",
        input: preset,
        path: ["variantId"],
        message: `${model.id} では使えない variantId: ${preset.variantId}`,
      });
    }
    if (!model.colorIds.includes(preset.colorId)) {
      ctx.addIssue({
        code: "custom",
        input: preset,
        path: ["colorId"],
        message: `${model.id} では使えない colorId: ${preset.colorId}`,
      });
    }
    preset.accessoryIds.forEach((accessoryId, index) => {
      if (!model.accessoryIds.includes(accessoryId)) {
        ctx.addIssue({
          code: "custom",
          input: preset,
          path: ["accessoryIds", index],
          message: `${model.id} では使えない accessoryId: ${accessoryId}`,
        });
      }
    });
  });
