import {
  type AvatarParts,
  paletteId,
  readPalette,
  type MyAvatar,
  MyAvatarSchema,
  type OwnerId,
} from "@alterneko/contracts";
import { initialPalette, manifest } from "./avatar-manifest.ts";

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
    parts: readPalette(row.preset_id) ?? manifest.defaults,
    publicBio: row.public_bio,
    revision: row.revision,
  });

const findAvatarRow = (db: D1Database, ownerId: OwnerId) =>
  db
    .prepare(`SELECT ${AVATAR_COLUMNS} FROM avatars WHERE owner_id = ?`)
    .bind(ownerId)
    .first<AvatarRow>();

/** ログインでは表示名を決めないので、この名前で作る。ホストの LLM がチャットでご主人に聞いて付け直す (ADR-012) */
export const INITIAL_DISPLAY_NAME = "名無しの猫";

/**
 * 閲覧者のアバターを返す。まだなければ、初期配色と「名無しの猫」の表示名で作ってから返す (#6)。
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
  const now = new Date().toISOString();
  // 同じユーザーの最初の呼び出しが重なったときは、あとの INSERT を何もしないで済ませ、先に作られた行を返す。
  await db
    .prepare(
      "INSERT INTO avatars (avatar_id, owner_id, display_name, preset_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (owner_id) DO NOTHING",
    )
    .bind(
      `av_${crypto.randomUUID()}`,
      ownerId,
      INITIAL_DISPLAY_NAME,
      initialPalette,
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

/**
 * 保存されている配色に parts を重ねた、保存前の配色を preset_id の形で返す (ADR-041)。
 * D1 には何も書かない。アバターがまだなければ作らず、初期配色に重ねる。
 *
 * @example
 * await previewPalette(env.DB, viewer.ownerId, { hair: "#FFB7C5" }); // => "mint1-FFB7C5…"
 */
export const previewPalette = async (
  db: D1Database,
  ownerId: OwnerId,
  parts: Partial<AvatarParts> = {},
): Promise<string> => {
  const row = await findAvatarRow(db, ownerId);
  const current = row === null ? manifest.defaults : toMyAvatar(row).parts;
  return paletteId({ ...current, ...parts });
};

/** update_avatar で変えるもの。渡さなかった項目は今の値のまま */
export type AvatarChanges = {
  parts?: Partial<AvatarParts>;

  displayName?: string;
};

export type UpdateAvatarResult =
  | { ok: true; avatar: MyAvatar }
  | { ok: false; reason: "revision_conflict"; currentRevision: number };

/**
 * 閲覧者のアバターの外見と表示名を変える。expectedRevision が保存されている revision と違えば変えない。
 * parts は指定された色のみ、displayName は DisplayNameSchema に通したものを渡す。
 *
 * @example
 * const result = await updateAvatar(env.DB, viewer.ownerId, { displayName: "みけ" }, 0);
 * if (!result.ok) result.currentRevision; // => 1
 */
export const updateAvatar = async (
  db: D1Database,
  ownerId: OwnerId,
  changes: AvatarChanges,
  expectedRevision: number,
): Promise<UpdateAvatarResult> => {
  // 初めての呼び出しが update_avatar でも revision 0 のアバターに対して比べられるよう、先に作っておく。
  const current = await getOrCreateAvatar(db, ownerId);
  if (current.revision !== expectedRevision) {
    return {
      ok: false,
      reason: "revision_conflict",
      currentRevision: current.revision,
    };
  }
  // 読み取った版の外見に指定分だけを重ねる。出会いの記録にも従来通り ID を保存する。
  const colors = changes.parts
    ? paletteId({ ...current.parts, ...changes.parts })
    : null;
  const updated = await db
    .prepare(
      `UPDATE avatars SET preset_id = COALESCE(?, preset_id), display_name = COALESCE(?, display_name), revision = revision + 1, updated_at = ? WHERE owner_id = ? AND revision = ? RETURNING ${AVATAR_COLUMNS}`,
    )
    // D1 の bind は undefined を受け付けないので、渡さなかった項目は null にして COALESCE で今の値を残す。
    .bind(
      colors,
      changes.displayName ?? null,
      new Date().toISOString(),
      ownerId,
      expectedRevision,
    )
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
