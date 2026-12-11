import type { CallToolResult } from "@modelcontextprotocol/server";
import { failWith } from "./tool-result.ts";

const INTERNAL_ERROR_MESSAGE =
  "サーバーで想定していない失敗が起きた。少しおいて同じツールを 1 回だけ呼び直す。また失敗したら、そのことをご主人に伝える。";

/**
 * ツールのハンドラーで想定していない例外が出たら、原因をログに残し、internal_error の ContractError を返す (#14)。
 * 包まないと MCP の SDK が例外の message をそのまま結果に入れ、D1 のエラー文などがホストの LLM に見える。
 *
 * @example
 * server.registerTool("get_my_avatar", config, catchUnexpectedFailure("get_my_avatar", async () => { … }));
 */
export const catchUnexpectedFailure =
  <Args extends unknown[]>(
    toolName: string,
    handler: (...args: Args) => CallToolResult | Promise<CallToolResult>,
  ) =>
  async (...args: Args): Promise<CallToolResult> => {
    try {
      return await handler(...args);
    } catch (error) {
      console.error(`${toolName} で想定していない失敗が起きた`, error);
      return failWith({
        code: "internal_error",
        message: INTERNAL_ERROR_MESSAGE,
      });
    }
  };
