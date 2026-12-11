import type { ContractError } from "@alterneko/contracts";
import type { CallToolResult } from "@modelcontextprotocol/server";

/**
 * App が読まないツールの結果を、content のテキストだけで返す。1 行目に結果の値の JSON を書き、そのあとに案内の文を続ける。
 * structuredContent を返すと、ChatGPT と Claude Code は content をモデルに渡さず、案内が届かない (#9)。
 * 案内の最後の行は次に呼ぶツールにするので (ADR-013)、JSON は先頭に置く。App が読む show_discoveries は使わない。
 *
 * @example
 * return textResult({ connectionId }, "接続を取り消した。");
 */
export const textResult = (value: unknown, text: string): CallToolResult => ({
  content: [{ type: "text", text: `${JSON.stringify(value)}\n${text}` }],
});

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
