import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  cloudflareResources,
  type DeployTarget,
} from "../cloudflare-resources.ts";
import {
  AVATARS_DIR,
  SERVED_AVATAR_DIRS,
  servedAvatarFiles,
} from "./served-avatars.ts";

const isDeployTarget = (value: string | undefined): value is DeployTarget =>
  value === "production" || value === "preview";

// 使い方: node scripts/upload-avatars.ts <production|preview> [cf に渡すフラグ...]
// --local を付けると、pnpm dev が使うローカルの R2 に入れる。
const [target, ...flags] = process.argv.slice(2);
if (!isDeployTarget(target)) {
  throw new Error(`最初の引数は production か preview にする: ${target}`);
}

// Windows の cf は cf.cmd で shell を通さないと起動できないので、cf の本体 (Node のスクリプト) を node で直接起動する。
const cfEntry = fileURLToPath(
  new URL("../node_modules/cf/bin/cf", import.meta.url).href,
);

// キーは server が配る URL のパスと同じにする (例: avatars/runtime/test-v1.vrm)。
// 同じ名前のオブジェクトは上書きする。ファイル名に版を付けるので、中身の違う同じ名前は作らない (ADR-025)。
for (const dir of SERVED_AVATAR_DIRS) {
  for (const file of servedAvatarFiles(dir)) {
    const key = `avatars/${dir}/${file}`;
    const result = spawnSync(
      process.execPath,
      [
        cfEntry,
        "r2",
        "objects",
        "put",
        key,
        "--bucket-name",
        cloudflareResources[target].avatarBucketName,
        "--file",
        join(AVATARS_DIR, dir, file),
        "--content-type",
        "model/gltf-binary",
        ...flags,
      ],
      { stdio: "inherit" },
    );
    if (result.status !== 0) {
      throw new Error(`${key} を R2 に上げられなかった`);
    }
  }
}
