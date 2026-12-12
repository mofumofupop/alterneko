import { ContractErrorSchema, OwnerIdSchema } from "@alterneko/contracts";
import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MESSAGE_MAX_LENGTH } from "../src/conversation/limits.ts";
import { registerDiscoveryTools } from "../src/discoveries/discovery-tools.ts";
import { registerEncounterTools } from "../src/encounters/encounter-tools.ts";
import { registerAvatarTools } from "../src/identity/avatar-tools.ts";
import { registerConnectionTools } from "../src/identity/connection-tools.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";

// ツールだけを登録したサーバーで試す。#37 から createAlternekoMcpServer はビルドした App の HTML を読み込み、
// CI はテストの前に App をビルドしないため。
const callTool = async (
  db: D1Database,
  name: string,
  args: Record<string, unknown>,
) => {
  const handler = createMcpHandler(
    () => {
      const server = new McpServer({ name: "test", version: "0.0.0" });
      const context = {
        env: { DB: db } as Env,
        viewer: { ownerId: OwnerIdSchema.parse("own_test"), grantId: "grant" },
        oauth: brokenOAuth,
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
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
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
  const { result } = JSON.parse(json) as {
    result: { isError?: boolean; content: { type: string; text: string }[] };
  };
  return { isError: result.isError ?? false, text: result.content[0]!.text };
};

const DB_ERROR = "D1_ERROR: no such table: secret_internal_table";

// どの文を投げても D1 の呼び出しが失敗するデータベース。
const brokenDb = {
  prepare: () => {
    throw new Error(DB_ERROR);
  },
  batch: () => Promise.reject(new Error(DB_ERROR)),
} as unknown as D1Database;

// グラントを読み書きすると、OAUTH_KV の呼び出しが失敗する OAuthHelpers。
const brokenOAuth = {
  listUserGrants: () => Promise.reject(new Error(DB_ERROR)),
  revokeGrant: () => Promise.reject(new Error(DB_ERROR)),
} as unknown as OAuthHelpers;

// avatars は users を参照するので、callTool の閲覧者 (own_test) のユーザーを先に作る。
const createViewerDb = () => {
  const { db, sqlite } = createInMemoryD1();
  sqlite
    .prepare(
      "INSERT INTO users (owner_id, created_at) VALUES ('own_test', '2026-12-11T00:00:00.000Z')",
    )
    .run();
  return { db, sqlite };
};

const ENCOUNTER_ID = "enc_00000000-0000-0000-0000-000000000000";
const DISCOVERY_ID = "disc_00000000-0000-0000-0000-000000000000";
const EVENT_ID = "evt_00000000-0000-0000-0000-000000000000";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ツールで想定していない例外が出たとき", () => {
  // D1 か OAUTH_KV を使うツールすべて。get_avatar_options はマニフェストしか読まない。
  it.each([
    ["get_my_avatar", {}],
    ["update_avatar", { parts: { hair: "#112233" }, expectedRevision: 0 }],
    ["start_encounter", {}],
    ["get_encounter", { encounterId: ENCOUNTER_ID }],
    [
      "send_encounter_message",
      { encounterId: ENCOUNTER_ID, text: "こんにちは" },
    ],
    [
      "submit_discoveries",
      {
        encounterId: ENCOUNTER_ID,
        items: [{ title: "t", summary: "s", evidenceEventIds: [EVENT_ID] }],
      },
    ],
    ["get_discoveries", {}],
    [
      "show_discoveries",
      { items: [{ discoveryId: DISCOVERY_ID, relevance: "r" }] },
    ],
    ["create_share_code", {}],
    ["list_connections", {}],
    ["revoke_connection", { connectionId: "other-grant" }],
  ])(
    "%s は internal_error を返し、原因はログにだけ残す",
    async (name, args) => {
      const log = vi.spyOn(console, "error").mockImplementation(() => {});

      const { isError, text } = await callTool(brokenDb, name, args);

      expect(isError).toBe(true);
      expect(ContractErrorSchema.parse(JSON.parse(text)).code).toBe(
        "internal_error",
      );
      expect(text).not.toContain("secret_internal_table");
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining(name),
        expect.objectContaining({ message: DB_ERROR }),
      );
    },
  );
});

describe("想定した失敗と引数の検証は、internal_error にしない", () => {
  it("ない出会いの get_encounter は not_found を返す", async () => {
    const { db } = createViewerDb();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const { isError, text } = await callTool(db, "get_encounter", {
      encounterId: ENCOUNTER_ID,
    });

    expect(isError).toBe(true);
    expect(ContractErrorSchema.parse(JSON.parse(text)).code).toBe("not_found");
    expect(log).not.toHaveBeenCalled();
  });

  it("上限より長い発言は、ハンドラーに届く前に拒否する (ADR-007)", async () => {
    const { db, sqlite } = createViewerDb();

    const { isError, text } = await callTool(db, "send_encounter_message", {
      encounterId: ENCOUNTER_ID,
      text: "あ".repeat(MESSAGE_MAX_LENGTH + 1),
    });

    expect(isError).toBe(true);
    expect(text).toContain("text");
    expect(text).not.toContain("internal_error");
    // ハンドラーはアバターを作るので、行がなければハンドラーまで届いていない。
    expect(sqlite.prepare("SELECT count(*) AS n FROM avatars").get()).toEqual({
      n: 0,
    });
  });
});
