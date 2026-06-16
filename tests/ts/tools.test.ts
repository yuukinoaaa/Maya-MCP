import { describe, expect, it } from "vitest";
import { createToolDefinitions } from "../../src/tools.js";

describe("MCP tool definitions", () => {
  it("does not register raw Maya Python execution by default", () => {
    const toolNames = createToolDefinitions({ enableRawPython: false }).map(
      (tool) => tool.name
    );

    expect(toolNames).toContain("maya_apply_scene_plan");
    expect(toolNames).toContain("maya_capture_view");
    expect(toolNames).not.toContain("maya_run_python");
  });

  it("registers raw Maya Python only when explicitly enabled", () => {
    const toolNames = createToolDefinitions({ enableRawPython: true }).map(
      (tool) => tool.name
    );

    expect(toolNames).toContain("maya_run_python");
  });

  it("requires outputDir on apply scene plan and capture view tools", () => {
    const tools = createToolDefinitions({ enableRawPython: false });
    const apply = tools.find((tool) => tool.name === "maya_apply_scene_plan");
    const capture = tools.find((tool) => tool.name === "maya_capture_view");

    expect(apply?.inputSchema.required).toContain("outputDir");
    expect(capture?.inputSchema.required).toContain("outputPath");
  });
});
