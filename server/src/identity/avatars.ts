import {
  type MyAvatar,
  MyAvatarSchema,
  type OwnerId,
} from "@alterneko/contracts";
import { manifest } from "./avatar-manifest.ts";

type AvatarRow = {
  avatar_id: string;
  display_name: string;
  preset_id: string;
  public_bio: string;
  revision: number;
};

const AVATAR_COLUMNS =
  "avatar_id, display_name, preset_id, public_bio, revision";

// owner_id は MyAvatar に入れない。ほかのユーザーや MCP App に渡さないため (ADR-010)。
const toMyAvatar = (row: AvatarRow) =>
  MyAvatarSchema.parse({
    avatarId: row.avatar_id,
    displayName: row.display_name,
    presetId: row.preset_id,
    publicBio: row.public_bio,
    revision: row.revision,
  });

const findAvatarRow = (db: D1Database, ownerId: OwnerId) =>
  db
    .prepare(`SELECT ${AVATAR_COLUMNS} FROM avatars WHERE owner_id = ?`)
    .bind(ownerId)
    .first<AvatarRow>();

// login_name はコードポイントで 32 文字までだが、DisplayNameSchema は UTF-16 のコード単位で 32 までなので、
// 絵文字などのサロゲートペアを含む名前は切り詰める。ペアの途中では切らない。
const toInitialDisplayName = (loginName: string) => {
  const chars = [...loginName];
  const overflowAt = chars.findIndex(
    (_, index) => chars.slice(0, index + 1).join("").length > 32,
  );
  return overflowAt === -1 ? loginName : chars.slice(0, overflowAt).join("");
};

/**
 * 閲覧者のアバターを返す。まだなければ、デフォルトのプリセットで作ってから返す (#6)。
 * 表示名はログイン名から作る。ログインを作り直すとき (#25) に、チャットで本人に聞いて決めるように変える。
 *
 * @example
 * const avatar = await getOrCreateAvatar(env.DB, viewer.ownerId);
 * avatar.revision; // => 0
 */
export const getOrCreateAvatar = async (
  db: D1Database,
  ownerId: OwnerId,
): Promise<MyAvatar> => {
  const found = await findAvatarRow(db, ownerId);
  if (found !== null) {
    return toMyAvatar(found);
  }
  const user = await db
    .prepare("SELECT login_name FROM users WHERE owner_id = ?")
    .bind(ownerId)
    .first<{ login_name: string }>();
  if (user === null) {
    throw new Error("認証されたユーザーが users にない");
  }
  const now = new Date().toISOString();
  // 同じユーザーの最初の呼び出しが重なったときは、あとの INSERT を何もしないで済ませ、先に作られた行を返す。
  await db
    .prepare(
      "INSERT INTO avatars (avatar_id, owner_id, display_name, preset_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (owner_id) DO NOTHING",
    )
    .bind(
      `av_${crypto.randomUUID()}`,
      ownerId,
      toInitialDisplayName(user.login_name),
      manifest.presets[0].id,
      now,
      now,
    )
    .run();
  const created = await findAvatarRow(db, ownerId);
  if (created === null) {
    throw new Error("アバターを作れず、既存のアバターも見つからなかった");
  }
  return toMyAvatar(created);
};

export type UpdatePresetResult =
  | { ok: true; avatar: MyAvatar }
  | { ok: false; reason: "revision_conflict"; currentRevision: number };

/**
 * 閲覧者のアバターの外見を変える。expectedRevision が保存されている revision と違えば変えない。
 * presetId はマニフェストにあるものを渡す (createPresetIdSchema で確かめる)。
 *
 * @example
 * const result = await updateAvatarPreset(env.DB, viewer.ownerId, "pink-ribbon", 0);
 * if (!result.ok) result.currentRevision; // => 1
 */
export const updateAvatarPreset = async (
  db: D1Database,
  ownerId: OwnerId,
  presetId: string,
  expectedRevision: number,
): Promise<UpdatePresetResult> => {
  // 初めての呼び出しが update_avatar でも revision 0 のアバターに対して比べられるよう、先に作っておく。
  const current = await getOrCreateAvatar(db, ownerId);
  if (current.revision !== expectedRevision) {
    return {
      ok: false,
      reason: "revision_conflict",
      currentRevision: current.revision,
    };
  }
  const updated = await db
    .prepare(
      `UPDATE avatars SET preset_id = ?, revision = revision + 1, updated_at = ? WHERE owner_id = ? AND revision = ? RETURNING ${AVATAR_COLUMNS}`,
    )
    .bind(presetId, new Date().toISOString(), ownerId, expectedRevision)
    .first<AvatarRow>();
  if (updated === null) {
    // 読んだあとにほかの接続が先に変えた。
    const latest = await getOrCreateAvatar(db, ownerId);
    return {
      ok: false,
      reason: "revision_conflict",
      currentRevision: latest.revision,
    };
  }
  return { ok: true, avatar: toMyAvatar(updated) };
};
