import { McpServer } from "@modelcontextprotocol/server";
import { registerFixtureTools } from "./fixture-tools.ts";

export const createAlternekoMcpServer = () => {
  const server = new McpServer({ name: "alterneko", version: "0.0.0" });
  registerFixtureTools(server);
  return server;
};
