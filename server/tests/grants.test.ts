import { describe, expect, it } from "vitest";
import { grantExists } from "../src/identity/grants.ts";

// workers-oauth-provider がグラントを置くキーと同じ形で入れる、get だけの KV。
const kvWith = (keys: string[]) =>
  ({
    get: async (key: string) => (keys.includes(key) ? "{}" : null),
  }) as unknown as KVNamespace;

describe("grantExists", () => {
  it("トークンを発行したグラントが KV にあれば true", async () => {
    const kv = kvWith(["grant:user-a:grant-1"]);
    expect(await grantExists(kv, "user-a:grant-1:secret")).toBe(true);
  });

  // revokeGrant がトークンを消し漏らしても、グラントが消えていれば /mcp で断れる (#76)。
  it("グラントが取り消されて KV になければ false", async () => {
    const kv = kvWith(["grant:user-a:grant-2"]);
    expect(await grantExists(kv, "user-a:grant-1:secret")).toBe(false);
  });

  it("ほかのユーザーの同じ ID のグラントは、そのトークンのグラントとして扱わない", async () => {
    const kv = kvWith(["grant:user-b:grant-1"]);
    expect(await grantExists(kv, "user-a:grant-1:secret")).toBe(false);
  });
});
