import { McpServer } from "@modelcontextprotocol/server";
import { registerDiscoveryTools } from "../discoveries/discovery-tools.ts";
import { registerEncounterTools } from "../encounters/encounter-tools.ts";
import { registerAvatarTools } from "../identity/avatar-tools.ts";

export const createAlternekoMcpServer = () => {
  const server = new McpServer({ name: "alterneko", version: "0.0.0" });
  registerAvatarTools(server);
  registerEncounterTools(server);
  registerDiscoveryTools(server);
  return server;
};
