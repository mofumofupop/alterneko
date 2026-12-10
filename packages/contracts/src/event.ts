import * as z from "zod/v4";
import {
  AvatarIdSchema,
  DiscoveryIdSchema,
  EncounterIdSchema,
  EventIdSchema,
} from "./ids.ts";
import { TimestampSchema } from "./time.ts";

/**
 * いまサーバーが割り当てている会話の操作 (demo-ai-to-ai#17 の ops)。
 * `message.exchanged` の `act` はこれ以外の値も入りうるので、知らない値はデフォルトの演出で表示する。
 *
 * @example
 * const known = KnownMessageActSchema.safeParse(event.payload.act);
 * const animation = known.success ? animationFor(known.data) : defaultAnimation;
 */
export const KnownMessageActSchema = z.enum([
  "bring_in",
  "learn",
  "push_back",
  "ask_scene",
  "make_try",
]);
export type KnownMessageAct = z.infer<typeof KnownMessageActSchema>;

const eventBase = {
  id: EventIdSchema,
  encounterId: EncounterIdSchema,
  /** 同じ出会いの中で一意で、再生の順番を決める。createdAt は記録のためだけに使う。 */
  sequence: z.number().int().nonnegative(),
  createdAt: TimestampSchema,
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
    payload: z.strictObject({
      /** 相手の AI に送った 1 ターンの発言の全文。公開範囲はその出会いの参加者だけ */
      text: z.string().min(1).max(2000),
      /** サーバーがこの発言に割り当てた会話の操作。割り当てなかったときは省く */
      act: z.string().min(1).max(64).optional(),
    }),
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
