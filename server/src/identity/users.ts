import { OwnerIdSchema } from "@alterneko/contracts";
import { getOrCreateAvatar } from "./avatars.ts";

/**
 * 新しいユーザーと、そのアバターを作る。ログインの画面で「Alterneko をはじめる」を押したときに呼ぶ (ADR-012)。
 * 前のユーザーを cookie などで覚えておくことはしないので、押すたびに別のユーザーになる。
 *
 * @example
 * const ownerId = await createUser(env.DB); // => "own_…"
 */
export const createUser = async (db: D1Database) => {
  const ownerId = OwnerIdSchema.parse(`own_${crypto.randomUUID()}`);
  await db
    .prepare("INSERT INTO users (owner_id, created_at) VALUES (?, ?)")
    .bind(ownerId, new Date().toISOString())
    .run();
  await getOrCreateAvatar(db, ownerId);
  return ownerId;
};
