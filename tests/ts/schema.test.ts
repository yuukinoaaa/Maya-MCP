import { describe, expect, it } from "vitest";
import { validateApplyScenePlanArgs } from "../../src/schema.js";

describe("apply scene plan schema", () => {
  it("requires an output directory for file-producing scene operations", () => {
    expect(() =>
      validateApplyScenePlanArgs({
        plan: {
          operations: [{ op: "add", id: "floor", kind: "cube" }]
        }
      })
    ).toThrow(/outputDir/);
  });

  it("accepts incremental add, update, and delete operations with stable ids", () => {
    const result = validateApplyScenePlanArgs({
      outputDir: "C:/tmp/maya-mcp",
      plan: {
        rootName: "Maya_MCP_Root",
        operations: [
          {
            op: "add",
            id: "floor",
            kind: "cube",
            name: "Floor",
            transform: { translation: [0, -0.05, 0], scale: [8, 0.1, 8] },
            material: { name: "mat_floor", color: [0.2, 0.2, 0.22] }
          },
          {
            op: "update",
            id: "floor",
            transform: { scale: [10, 0.1, 10] }
          },
          { op: "delete", id: "temporary_block" }
        ]
      }
    });

    expect(result.outputDir).toBe("C:/tmp/maya-mcp");
    expect(result.plan.operations).toHaveLength(3);
  });
});
