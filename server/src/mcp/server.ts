import { McpServer } from "@modelcontextprotocol/server";

export const createAlternekoMcpServer = () =>
  new McpServer({ name: "alterneko", version: "0.0.0" });
