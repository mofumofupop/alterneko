import * as z from "zod/v4";
import {
  AvatarIdSchema,
  DiscoveryIdSchema,
  EncounterIdSchema,
  EventIdSchema,
} from "./ids.ts";

const eventBase = {
  id: EventIdSchema,
  encounterId: EncounterIdSchema,
  /** 同じ出会いの中で一意で、再生の順番を決める。createdAt は記録のためだけに使う。 */
  sequence: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  actorAvatarId: AvatarIdSchema,
};

export const WorldEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...eventBase,
    type: z.literal("encounter.started"),
    targetAvatarId: AvatarIdSchema,
    payload: z.strictObject({}),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal("message.exchanged"),
    targetAvatarId: AvatarIdSchema,
    /** 公開してよい発言だけを入れる。内部の会話ログの全文は入れない。 */
    payload: z.strictObject({ text: z.string().min(1) }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal("discovery.found"),
    targetAvatarId: AvatarIdSchema.optional(),
    payload: z.strictObject({ discoveryId: DiscoveryIdSchema }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal("encounter.ended"),
    targetAvatarId: AvatarIdSchema.optional(),
    payload: z.strictObject({}),
  }),
]);
export type WorldEvent = z.infer<typeof WorldEventSchema>;
