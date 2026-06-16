import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { handleToolCall } from "../../src/handlers.js";
import type { MayaSessionManager } from "../../src/session.js";

describe("tool call handlers", () => {
  it("returns image content when apply scene plan returns a screenshot path", async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "maya-mcp-handler-"));
    const screenshotPath = path.join(tempDir, "scene.png");
    await fs.writeFile(screenshotPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const manager = {
      bridge: async () => ({
        call: async () => ({
          root: "Maya_MCP_Root",
          operationsApplied: 1,
          screenshot: { outputPath: screenshotPath }
        })
      })
    } as unknown as MayaSessionManager;

    const result = await handleToolCall(
      "maya_apply_scene_plan",
      {
        outputDir: tempDir,
        plan: { operations: [{ op: "add", id: "floor", kind: "cube" }] }
      },
      manager
    );

    expect(result.isError).not.toBe(true);
    expect(result.content.find((item) => item.type === "image")).toEqual({
      type: "image",
      data: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64"),
      mimeType: "image/png"
    });
  });
});
