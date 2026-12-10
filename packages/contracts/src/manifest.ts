import * as z from "zod/v4";
import { AvatarPresetIdSchema } from "./avatar.ts";

const AvatarPresetSchema = z.strictObject({
  id: AvatarPresetIdSchema,
  /** ホストの LLM が自然言語で外見を選ぶときに読む名前 */
  label: z.string().min(1).max(60),
  /** assets/ からの相対パス。例: avatars/runtime/default-v1.vrm */
  asset: z.string().min(1),
  colorId: z.string().min(1),
  accessoryIds: z.array(z.string().min(1)),
});

/** 名前の付いた外見のプリセットの一覧。assets/avatars/manifest.json の形 */
export const AvatarManifestSchema = z
  .strictObject({
    schemaVersion: z.literal("2.0"),
    presets: z.array(AvatarPresetSchema).min(1),
  })
  .refine(
    (manifest) =>
      new Set(manifest.presets.map((preset) => preset.id)).size ===
      manifest.presets.length,
    { message: "presets の id が重複している", path: ["presets"] },
  );
export type AvatarManifest = z.infer<typeof AvatarManifestSchema>;

/**
 * マニフェストにあるプリセットの ID だけを通すスキーマを作る。
 *
 * @example
 * const PresetIdSchema = createPresetIdSchema(manifest);
 * const presetId = PresetIdSchema.parse(input.presetId);
 */
export const createPresetIdSchema = (manifest: AvatarManifest) =>
  AvatarPresetIdSchema.refine(
    (presetId) => manifest.presets.some((preset) => preset.id === presetId),
    { message: "マニフェストにない presetId" },
  );
