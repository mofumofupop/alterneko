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

/** App はどのツールも呼ばないので、ツールはモデルにだけ見せる (ADR-008) */
export const modelOnly = { ui: { visibility: ["model"] } };
