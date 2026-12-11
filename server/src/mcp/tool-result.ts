import type { ContractError } from "@alterneko/contracts";
import type { CallToolResult } from "@modelcontextprotocol/server";

/**
 * 契約のエラーを、ホストの LLM が読めるツールの失敗として返す。
 *
 * @example
 * return failWith({ code: "not_found", message: `encounterId: ${encounterId}` });
 */
export const failWith = (error: ContractError): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(error) }],
  isError: true,
});

/**
 * ツールの _meta。App はどのツールも呼ばないので、ツールはモデルにだけ見せる (ADR-008)。
 * invoking と invoked は、ChatGPT がツールの実行中と実行後に出す 64 文字までの文。
 * 付けていなかった #13 では、ChatGPT がツールと関係のない名前 (「診療記録の取得」など) を出した。
 *
 * @example
 * _meta: modelOnly({ invoking: "猫が出かけています", invoked: "猫が出かけました" }),
 */
export const modelOnly = ({
  invoking,
  invoked,
  resourceUri,
}: {
  invoking: string;
  invoked: string;
  /** ツールの結果を表示する App のリソース */
  resourceUri?: string;
}) => ({
  ui: {
    visibility: ["model"],
    ...(resourceUri === undefined ? {} : { resourceUri }),
  },
  "openai/toolInvocation/invoking": invoking,
  "openai/toolInvocation/invoked": invoked,
});
