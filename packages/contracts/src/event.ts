import * as z from "zod/v4";

const eventBase = {
  id: z.string().min(1),
  encounterId: z.string().min(1),
  sequence: z.number().int().nonnegative(),
  createdAt: z.iso.datetime(),
  actorAvatarId: z.string().min(1),
};

export const WorldEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...eventBase,
    type: z.literal("encounter.started"),
    targetAvatarId: z.string().min(1),
    payload: z.strictObject({}),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal("message.exchanged"),
    targetAvatarId: z.string().min(1),
    payload: z.strictObject({ text: z.string().min(1) }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal("discovery.found"),
    targetAvatarId: z.string().min(1).optional(),
    payload: z.strictObject({ discoveryId: z.string().min(1) }),
  }),
  z.strictObject({
    ...eventBase,
    type: z.literal("encounter.ended"),
    targetAvatarId: z.string().min(1).optional(),
    payload: z.strictObject({}),
  }),
]);
export type WorldEvent = z.infer<typeof WorldEventSchema>;
