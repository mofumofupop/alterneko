import { execSync } from "node:child_process";
import { D1_DATABASE_ID } from "../d1-database.ts";

// cf d1 migrations apply はバインディング名を受け付けず、データベースの id が要る。
// Windows では cf が cf.cmd なので、shell を通して 1 つの文字列で実行する。
const flags = process.argv.slice(2).join(" ");
execSync(`cf d1 migrations apply ${D1_DATABASE_ID} ${flags}`, {
  stdio: "inherit",
});
