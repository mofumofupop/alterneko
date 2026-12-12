import { OwnerIdSchema } from "@alterneko/contracts";
import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import {
  DISCOVERY_EVIDENCE_GUIDE,
  DISCOVERY_LENGTH_GUIDE,
  RELEVANCE_LENGTH_GUIDE,
  RELEVANCE_VOICE_GUIDE,
} from "../src/conversation/guidance.ts";
import { registerDiscoveryTools } from "../src/discoveries/discovery-tools.ts";
import { registerEncounterTools } from "../src/encounters/encounter-tools.ts";
import { registerAvatarTools } from "../src/identity/avatar-tools.ts";
import { registerConnectionTools } from "../src/identity/connection-tools.ts";

type ListedTool = {
  name: string;
  title?: string;
  description?: string;
  annotations?: {
    readOnlyHint?: boolean;
    destructiveHint?: boolean;
    openWorldHint?: boolean;
  };
  _meta?: Record<string, unknown>;
};

// tool-failures.test.ts と同じく、App の HTML を読まないようツールだけを登録する。
const listTools = async () => {
  const handler = createMcpHandler(
    () => {
      const server = new McpServer({ name: "test", version: "0.0.0" });
      const context = {
        env: {} as Env,
        viewer: { ownerId: OwnerIdSchema.parse("own_test"), grantId: "grant" },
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
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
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
  const { result } = JSON.parse(json) as { result: { tools: ListedTool[] } };
  return result.tools;
};

const tools = await listTools();

// ChatGPT は annotations を見て、ツールの呼び出しにご主人の承認や自動審査を挟むかを決める (#13)。
// get_encounter、アバターを読むツール、show_discoveries は D1 に書き込むが、読むだけに数える。理由は docs/contracts.md のツールの節にある。
const READ_ONLY = [
  "get_avatar_options",
  "get_my_avatar",
  "get_encounter",
  "get_discoveries",
  "show_discoveries",
  "list_connections",
];
// ほかのユーザーの猫やご主人に見えるものを作るツール。
const OPEN_WORLD = [
  "update_avatar",
  "start_encounter",
  "send_encounter_message",
];
const DESTRUCTIVE = ["revoke_connection"];

describe("ホストに見せるツールの名前と性質", () => {
  it("12 個のツールをすべて調べている", () => {
    expect(tools.map((tool) => tool.name).toSorted()).toEqual(
      [
        ...READ_ONLY,
        "update_avatar",
        "start_encounter",
        "send_encounter_message",
        "submit_discoveries",
        "create_share_code",
        "revoke_connection",
      ].toSorted(),
    );
  });

  it.each(tools.map((tool) => [tool.name, tool] as const))(
    "%s は日本語の title と、実行中と実行後の短い文を持つ",
    (_, tool) => {
      expect(tool.title).toMatch(/\p{Script=Hiragana}|\p{Script=Han}/u);
      for (const key of [
        "openai/toolInvocation/invoking",
        "openai/toolInvocation/invoked",
      ]) {
        const status = tool._meta?.[key];
        expect(typeof status === "string" && status.length).toBeGreaterThan(0);
        expect((status as string).length).toBeLessThanOrEqual(64);
      }
    },
  );

  it.each(tools.map((tool) => [tool.name, tool] as const))(
    "%s は 3 つのヒントをすべて、性質のとおりに持つ",
    (name, tool) => {
      expect(tool.annotations).toEqual({
        readOnlyHint: READ_ONLY.includes(name),
        destructiveHint: DESTRUCTIVE.includes(name),
        openWorldHint: OPEN_WORLD.includes(name),
      });
    },
  );

  it("App が呼べないよう、どのツールもモデルにだけ見せたままにする (ADR-008)", () => {
    for (const tool of tools) {
      expect(tool._meta?.ui).toMatchObject({ visibility: ["model"] });
    }
  });
});

describe("発見のツールの説明 (#62)", () => {
  const descriptionOf = (name: string) =>
    tools.find((tool) => tool.name === name)?.description ?? "";

  it("submit_discoveries の説明に、根拠の選び方と長さの目安がある", () => {
    expect(descriptionOf("submit_discoveries")).toContain(
      DISCOVERY_EVIDENCE_GUIDE,
    );
    expect(descriptionOf("submit_discoveries")).toContain(
      DISCOVERY_LENGTH_GUIDE,
    );
  });

  it("show_discoveries の説明に、relevance の口調と長さの目安がある", () => {
    expect(descriptionOf("show_discoveries")).toContain(RELEVANCE_VOICE_GUIDE);
    expect(descriptionOf("show_discoveries")).toContain(RELEVANCE_LENGTH_GUIDE);
  });
});
