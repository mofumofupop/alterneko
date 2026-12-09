import { McpServer } from "@modelcontextprotocol/server";

export const createNyarcadeMcpServer = () =>
  new McpServer({ name: "nyarcade", version: "0.0.0" });
