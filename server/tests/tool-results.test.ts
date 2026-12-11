import { OwnerIdSchema } from "@alterneko/contracts";
import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import * as z from "zod/v4";
import { registerDiscoveryTools } from "../src/discoveries/discovery-tools.ts";
import { registerEncounterTools } from "../src/encounters/encounter-tools.ts";
import { registerAvatarTools } from "../src/identity/avatar-tools.ts";
import { registerConnectionTools } from "../src/identity/connection-tools.ts";
import { textResult } from "../src/mcp/tool-result.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";

type ToolResult = {
  content: { type: string; text: string }[];
  structuredContent?: unknown;
  isError?: boolean;
};

// tool-failures.test.ts と同じく、App の HTML を読まないようツールだけを登録する。
const rpc = async (
  db: D1Database,
  ownerId: string,
  method: string,
  params?: unknown,
) => {
  const handler = createMcpHandler(
    () => {
      const server = new McpServer({ name: "test", version: "0.0.0" });
      const context = {
        env: { DB: db } as Env,
        viewer: { ownerId: OwnerIdSchema.parse(ownerId), grantId: "grant" },
        oauth: {} as OAuthHelpers,
      };
      registerAvatarTools(server, context);
      registerEncounterTools(server, context);
      registerDiscoveryTools(server, context);
      registerConnectionTools(server, context);
      return server;
    },
    { responseMode: "json" },
  );
  const response = await handler.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  // 返し方は SDK が決める (JSON か SSE)。SSE なら最後の data 行が結果。
  const body = await response.text();
  const json = body.startsWith("{")
    ? body
    : body
        .split("\n")
        .filter((line) => line.startsWith("data: "))
        .at(-1)!
        .slice("data: ".length);
  return (JSON.parse(json) as { result: unknown }).result;
};

const setup = () => {
  const { db, sqlite } = createInMemoryD1();
  for (const ownerId of ["own_mike", "own_tama"]) {
    sqlite
      .prepare(
        "INSERT INTO users (owner_id, created_at) VALUES (?, '2026-12-11T00:00:00.000Z')",
      )
      .run(ownerId);
  }
  const callTool = async (
    ownerId: string,
    name: string,
    args: Record<string, unknown> = {},
  ) => {
    const result = (await rpc(db, ownerId, "tools/call", {
      name,
      arguments: args,
    })) as ToolResult;
    expect(result.isError ?? false).toBe(false);
    const [jsonLine, ...guidance] = result.content[0]!.text.split("\n");
    return {
      structuredContent: result.structuredContent,
      value: JSON.parse(jsonLine!) as Record<string, unknown>,
      guidance: guidance.join("\n"),
    };
  };
  return { db, callTool };
};

// ChatGPT と Claude Code は、structuredContent がある結果から content をモデルに渡さない (#9)。
describe("ツールの結果の返し方", () => {
  it("outputSchema を宣言するのは、App が読む show_discoveries だけ", async () => {
    const { db } = setup();
    const { tools } = (await rpc(db, "own_mike", "tools/list")) as {
      tools: { name: string; outputSchema?: unknown }[];
    };
    expect(
      tools
        .filter((tool) => tool.outputSchema !== undefined)
        .map((tool) => tool.name),
    ).toEqual(["show_discoveries"]);
  });

  it("App が読まないツールは structuredContent を返さず、1 行目に値の JSON、そのあとに案内を書く", async () => {
    const { callTool } = setup();
    const result = await callTool("own_mike", "get_my_avatar");
    expect(result.structuredContent).toBeUndefined();
    expect(result.value).toMatchObject({
      displayName: "名無しの猫",
      revision: 0,
    });
    expect(result.guidance).toContain("表示名がまだ決まっていない");
  });

  it("出会いの結果の JSON には、引用の外に出さないよう相手の displayName を入れない", async () => {
    const { callTool } = setup();
    await callTool("own_tama", "get_my_avatar");
    await callTool("own_tama", "update_avatar", {
      displayName: "相手が付けた名前",
      expectedRevision: 0,
    });
    await callTool("own_tama", "start_encounter");
    const result = await callTool("own_mike", "start_encounter");

    expect(result.value).toMatchObject({ status: "active" });
    const participants = result.value.participants as Record<string, unknown>[];
    expect(participants).toHaveLength(2);
    for (const participant of participants) {
      expect(Object.keys(participant)).toEqual(["avatarId"]);
    }
    expect(result.guidance).not.toContain("相手が付けた名前");
  });

  it("値がスキーマに合わなければ、結果を書かずに投げる", () => {
    expect(() =>
      textResult(
        z.strictObject({ connectionId: z.string() }),
        { connectionId: "c", ownerId: "own_mike" } as never,
        "接続を取り消した。",
      ),
    ).toThrow();
  });
});
