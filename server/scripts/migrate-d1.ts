import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  cloudflareResources,
  type DeployTarget,
} from "../cloudflare-resources.ts";

const isDeployTarget = (value: string | undefined): value is DeployTarget =>
  value === "production" || value === "preview";

// 使い方: node scripts/migrate-d1.ts <production|preview> [cf に渡すフラグ...]
const [target, ...flags] = process.argv.slice(2);
if (!isDeployTarget(target)) {
  throw new Error(`最初の引数は production か preview にする: ${target}`);
}

// cf d1 migrations apply はバインディング名を受け付けず、データベースの id が要る。
// Windows の cf は cf.cmd で shell を通さないと起動できないので、cf の本体 (Node のスクリプト) を node で直接起動する。
const cfEntry = fileURLToPath(
  new URL("../node_modules/cf/bin/cf", import.meta.url).href,
);
const result = spawnSync(
  process.execPath,
  [
    cfEntry,
    "d1",
    "migrations",
    "apply",
    cloudflareResources[target].d1DatabaseId,
    ...flags,
  ],
  { stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
