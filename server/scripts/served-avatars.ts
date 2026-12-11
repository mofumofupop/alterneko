import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export const AVATARS_DIR = join(import.meta.dirname, "../../assets/avatars");

/** /avatars/ の下で配るフォルダ。source/ (.vroid など) は配らない (ADR-025) */
export const SERVED_AVATAR_DIRS = ["runtime", "motions"] as const;

const SERVED_AVATAR_FILE = /\.(vrm|vrma)$/i;

/**
 * assets/avatars/ の dir にある、配る .vrm と .vrma のファイル名。
 * 静的アセットに写すとき (vite.config.ts) と R2 に上げるとき (upload-avatars.ts) で、同じファイルを選ぶ。
 *
 * @example
 * servedAvatarFiles("runtime"); // => ["test-v1.vrm"]
 */
export const servedAvatarFiles = (dir: (typeof SERVED_AVATAR_DIRS)[number]) => {
  const from = join(AVATARS_DIR, dir);
  return existsSync(from)
    ? readdirSync(from).filter((file) => SERVED_AVATAR_FILE.test(file))
    : [];
};
