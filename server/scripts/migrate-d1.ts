import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { D1_DATABASE_ID } from "../d1-database.ts";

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
    D1_DATABASE_ID,
    ...process.argv.slice(2),
  ],
  { stdio: "inherit" },
);
process.exitCode = result.status ?? 1;
