import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import type { ToolContext } from "../mcp/tool-context.ts";
import { modelOnly } from "../mcp/tool-result.ts";
import { catchUnexpectedFailure } from "../mcp/unexpected-failure.ts";
import { createShareCode, SHARE_CODE_TTL_SECONDS } from "./share-codes.ts";

// App はこれらのツールを使わないので、スキーマは contracts に入れず server の中に置く (ADR-012)。
const NoArgumentsSchema = z.strictObject({});

const ShareCodeResultSchema = z.strictObject({
  code: z.string(),
  expiresAt: z.iso.datetime(),
});

/**
 * ほかの端末やホストとの接続のツール (create_share_code) を登録する (ADR-012)。
 *
 * @example
 * registerConnectionTools(server, context);
 */
export const registerConnectionTools = (
  server: McpServer,
  { env, viewer }: ToolContext,
) => {
  server.registerTool(
    "create_share_code",
    {
      description: `ご主人がほかの端末やホストでも同じ猫を使いたいと頼んだときに、使い捨ての共有のコードを出す。コードは ${SHARE_CODE_TTL_SECONDS / 60} 分で切れ、1 回使うと消える。新しく出すと前のコードは使えなくなる。`,
      inputSchema: NoArgumentsSchema,
      outputSchema: ShareCodeResultSchema,
      _meta: modelOnly,
    },
    catchUnexpectedFailure("create_share_code", async () => {
      const result = await createShareCode(env.DB, viewer.ownerId);
      return {
        content: [
          {
            type: "text",
            text: `共有のコード: ${result.code} (${result.expiresAt} まで、1 回だけ使える)
ご主人に、別の端末やホストで Alterneko をつなぎ、ログインの画面の「コードを持っている」にこのコードを入れるよう伝える。このコードを知っている人は、ご主人の猫として Alterneko を使える。ご主人だけに見せ、ほかの猫との会話には書かない。`,
          },
        ],
        structuredContent: result,
      };
    }),
  );
};
