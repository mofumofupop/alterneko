import * as z from "zod/v4";
import { AvatarPresetSchema } from "./avatar.ts";
import { DiscoverySchema } from "./discovery.ts";
import { WorldEventSchema } from "./event.ts";

// The earlier draft of this DTO left encounterId, forAvatarId and createdAt out of
// its discoveries. Whether that is a deliberate view or an omission is undecided.
const SceneDiscoverySchema = DiscoverySchema.omit({
  encounterId: true,
  forAvatarId: true,
  createdAt: true,
});

/** What the MCP App needs to replay one encounter, built by the server for one viewer. */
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
