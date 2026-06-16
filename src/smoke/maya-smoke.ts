#!/usr/bin/env node
import path from "node:path";
import { readConfig } from "../config.js";
import { HttpMayaBridgeClient } from "../bridgeClient.js";
import { MayaSessionManager } from "../session.js";

async function main(): Promise<void> {
  const outputDir = process.argv[2];
  if (!outputDir) {
    throw new Error("Usage: npm run smoke -- <outputDir>");
  }

  const manager = new MayaSessionManager(readConfig(), (record) => new HttpMayaBridgeClient(record));
  await manager.launch();
  const bridge = await manager.bridge();

  const result = await bridge.call("apply_scene_plan", {
    outputDir,
    plan: {
      rootName: "Maya_MCP_Root",
      operations: [
        {
          op: "add",
          id: "floor",
          kind: "cube",
          name: "Smoke_Floor",
          transform: { translation: [0, -0.05, 0], scale: [8, 0.1, 8] },
          material: { name: "mat_smoke_floor", color: [0.18, 0.2, 0.22] }
        },
        {
          op: "add",
          id: "tower",
          kind: "cube",
          name: "Smoke_Tower",
          transform: { translation: [0, 1, 0], scale: [1, 2, 1] },
          material: { name: "mat_smoke_tower", color: [0.1, 0.45, 0.8] }
        },
        {
          op: "add",
          id: "main_camera",
          kind: "camera",
          name: "Smoke_Camera",
          transform: { translation: [6, 4, 6], rotation: [-30, 45, 0] }
        }
      ],
      activeCameraId: "main_camera"
    }
  });

  const screenshot = await bridge.call("capture_view", {
    outputPath: path.join(outputDir, "maya-mcp-smoke.png"),
    width: 1280,
    height: 720
  });

  console.log(JSON.stringify({ result, screenshot }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

