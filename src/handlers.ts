import fs from "node:fs/promises";
import type { MayaSessionManager } from "./session.js";
import {
  validateApplyScenePlanArgs,
  validateCaptureViewArgs,
  validateImportAssetArgs,
  validatePathArgs,
  validateRawPythonArgs
} from "./schema.js";

export type McpContent =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

export type ToolResult = {
  content: McpContent[];
  isError?: boolean;
};

export async function handleToolCall(
  name: string,
  args: unknown,
  manager: MayaSessionManager
): Promise<ToolResult> {
  try {
    switch (name) {
      case "maya_status":
        return textResult(await manager.status());
      case "maya_launch":
        return textResult(await manager.launch());
      case "maya_apply_scene_plan": {
        const parsed = validateApplyScenePlanArgs(args);
        const bridge = await manager.bridge();
        const result = await bridge.call("apply_scene_plan", parsed);
        return resultWithOptionalScreenshot(result);
      }
      case "maya_capture_view": {
        const parsed = validateCaptureViewArgs(args);
        const bridge = await manager.bridge();
        const result = await bridge.call<{ outputPath: string }>("capture_view", parsed);
        const image = await fs.readFile(result.outputPath);
        return {
          content: [
            { type: "text", text: JSON.stringify(result, null, 2) },
            { type: "image", data: image.toString("base64"), mimeType: "image/png" }
          ]
        };
      }
      case "maya_save_scene": {
        const parsed = validatePathArgs(args);
        const bridge = await manager.bridge();
        return textResult(await bridge.call("save_scene", parsed));
      }
      case "maya_backup_scene": {
        const parsed = validatePathArgs(args);
        const bridge = await manager.bridge();
        return textResult(await bridge.call("backup_scene", parsed));
      }
      case "maya_import_asset": {
        const parsed = validateImportAssetArgs(args);
        const bridge = await manager.bridge();
        return textResult(await bridge.call("import_asset", parsed));
      }
      case "maya_run_python": {
        const parsed = validateRawPythonArgs(args);
        const bridge = await manager.bridge();
        return textResult(await bridge.call("run_python", parsed));
      }
      default:
        return errorResult(`Unknown tool: ${name}`);
    }
  } catch (error) {
    return errorResult(error instanceof Error ? error.message : String(error));
  }
}

function textResult(value: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }]
  };
}

async function resultWithOptionalScreenshot(value: unknown): Promise<ToolResult> {
  const content: McpContent[] = [{ type: "text", text: JSON.stringify(value, null, 2) }];
  const screenshotPath = extractScreenshotPath(value);
  if (screenshotPath) {
    const image = await fs.readFile(screenshotPath);
    content.push({ type: "image", data: image.toString("base64"), mimeType: "image/png" });
  }
  return { content };
}

function extractScreenshotPath(value: unknown): string | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }
  const screenshot = (value as { screenshot?: unknown }).screenshot;
  if (!screenshot || typeof screenshot !== "object") {
    return undefined;
  }
  const outputPath = (screenshot as { outputPath?: unknown }).outputPath;
  return typeof outputPath === "string" && outputPath ? outputPath : undefined;
}

function errorResult(message: string): ToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: message }]
  };
}
