import * as z from "zod/v4";
import { AvatarPresetSchema } from "./avatar.ts";
import { DiscoverySchema } from "./discovery.ts";
import { WorldEventSchema } from "./event.ts";

// 元の案 (docs/context.md 5-4) では discoveries から encounterId、forAvatarId、createdAt が抜けている。意図して除いたのか書き漏れなのかは未決。
const SceneDiscoverySchema = DiscoverySchema.omit({
  encounterId: true,
  forAvatarId: true,
  createdAt: true,
});

/** MCP App が 1 回の出会いを再生するためのデータ。サーバーが閲覧者ごとに組み立てる。 */
export const EncounterSceneSchema = z.strictObject({
  schemaVersion: z.literal("1.0"),
  encounterId: z.string().min(1),
  scene: z.strictObject({ environmentId: z.string().min(1) }),
  avatars: z.array(
    z.strictObject({
      avatarId: z.string().min(1),
      displayName: z.string().min(1),
      ...AvatarPresetSchema.shape,
    }),
  ),
  events: z.array(WorldEventSchema),
  discoveries: z.array(SceneDiscoverySchema),
});
export type EncounterScene = z.infer<typeof EncounterSceneSchema>;
