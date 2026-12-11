import { existsSync } from "node:fs";
import { join } from "node:path";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { describe, expect, it } from "vitest";
import { alternekoServerInfo } from "../src/mcp/server-info.ts";

const initialize = async (origin: string) => {
  const handler = createMcpHandler(
    () => new McpServer(alternekoServerInfo(origin)),
    { responseMode: "json" },
  );
  const response = await handler.fetch(
    new Request(`${origin}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-11-25",
          capabilities: {},
          clientInfo: { name: "test", version: "0.0.0" },
        },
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
    result: { serverInfo: Record<string, unknown> };
  };
  return result.serverInfo;
};

describe("MCP の initialize で返すサーバーの情報", () => {
  it("表示名に Alterneko を、アイコンにリクエストを受けた origin の /icon.png を返す", async () => {
    const serverInfo = await initialize("https://alterneko.example");
    expect(serverInfo).toMatchObject({
      title: "Alterneko",
      icons: [
        {
          src: "https://alterneko.example/icon.png",
          mimeType: "image/png",
        },
      ],
    });
  });

  it("/icon.png の元になるファイルがリポジトリにある", () => {
    expect(
      existsSync(
        join(import.meta.dirname, "../../assets/brand/alterneko-icon.png"),
      ),
    ).toBe(true);
  });
});
