#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import { readConfig } from "./config.js";
import { HttpMayaBridgeClient } from "./bridgeClient.js";
import { MayaSessionManager } from "./session.js";
import { createToolDefinitions } from "./tools.js";
import { handleToolCall } from "./handlers.js";

export function createMayaMcpServer() {
  const config = readConfig();
  const manager = new MayaSessionManager(
    config,
    (record) => new HttpMayaBridgeClient(record)
  );
  const tools = createToolDefinitions({ enableRawPython: config.enableRawPython });

  const server = new Server(
    { name: "maya-mcp", version: "0.1.0" },
    {
      capabilities: { tools: {} },
      instructions:
        "Use maya_launch first, then send structured scene plans to maya_apply_scene_plan. Always provide explicit output paths."
    }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    handleToolCall(request.params.name, request.params.arguments ?? {}, manager)
  );

  return server;
}

export async function main(): Promise<void> {
  const server = createMayaMcpServer();
  await server.connect(new StdioServerTransport());
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

