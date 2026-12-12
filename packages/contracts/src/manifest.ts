import * as z from "zod/v4";

export const partLabels = {
  hair: "髪、猫耳の地色、しっぽ",
  iris: "虹彩の基準色。明暗、瞳孔とハイライトは維持",
  hoodie: "パーカー本体とフード",
  skirt: "スカート",
  accent: "猫耳のライン、ポケットの印、フードのひもの先端",
} as const;
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const AvatarPartsSchema = z.strictObject({
  hair: hex.describe(partLabels.hair),
  iris: hex.describe(partLabels.iris),
  hoodie: hex.describe(partLabels.hoodie),
  skirt: hex.describe(partLabels.skirt),
  accent: hex.describe(partLabels.accent),
});
export type AvatarParts = z.infer<typeof AvatarPartsSchema>;

// 出会い時の配色も既存の64文字の列に保存する。v1 の並びは固定。
export function paletteId(parts: AvatarParts) {
  const { hair, iris, hoodie, skirt, accent } = AvatarPartsSchema.parse(parts);
  return (
    "mint1-" +
    [hair, iris, hoodie, skirt, accent]
      .map((c) => c.slice(1).toUpperCase())
      .join("")
  );
}
export function readPalette(id: string): AvatarParts | undefined {
  if (!/^mint1-[0-9A-F]{30}$/.test(id)) return undefined;
  const color = (offset: number) => "#" + id.slice(offset, offset + 6);
  return {
    hair: color(6),
    iris: color(12),
    hoodie: color(18),
    skirt: color(24),
    accent: color(30),
  };
}

/** 使用するモデルと、元のテクスチャに対応する初期配色。 */
export const AvatarManifestSchema = z.strictObject({
  schemaVersion: z.literal("3.0"),
  asset: z.string().min(1),
  defaults: AvatarPartsSchema,
});
export type AvatarManifest = z.infer<typeof AvatarManifestSchema>;
