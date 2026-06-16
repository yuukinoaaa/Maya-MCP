export type JsonSchema = {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
};

export type ToolDefinition = {
  name: string;
  description: string;
  inputSchema: JsonSchema;
};

const emptyInputSchema: JsonSchema = {
  type: "object",
  properties: {},
  additionalProperties: false
};

const outputDirProperty = {
  type: "string",
  description: "Existing or creatable directory for generated screenshots and scene outputs."
};

export function createToolDefinitions(options: { enableRawPython: boolean }): ToolDefinition[] {
  const tools: ToolDefinition[] = [
    {
      name: "maya_status",
      description: "Report whether the MCP server is connected to a Maya bridge session.",
      inputSchema: emptyInputSchema
    },
    {
      name: "maya_launch",
      description:
        "Connect to an existing Maya bridge or launch Maya 2025 with a temporary bridge injection.",
      inputSchema: emptyInputSchema
    },
    {
      name: "maya_apply_scene_plan",
      description:
        "Apply a structured incremental scene plan under the MCP root group and return a summary plus screenshot.",
      inputSchema: {
        type: "object",
        required: ["outputDir", "plan"],
        additionalProperties: false,
        properties: {
          outputDir: outputDirProperty,
          plan: {
            type: "object",
            description:
              "Scene plan with rootName, operations, and optional activeCameraId. Operations support add/update/delete by stable id."
          }
        }
      }
    },
    {
      name: "maya_capture_view",
      description: "Capture the current Maya viewport to a PNG path and return image content plus the path.",
      inputSchema: {
        type: "object",
        required: ["outputPath"],
        additionalProperties: false,
        properties: {
          outputPath: {
            type: "string",
            description: "PNG file path to write."
          },
          width: { type: "integer", minimum: 64, maximum: 8192, default: 1280 },
          height: { type: "integer", minimum: 64, maximum: 8192, default: 720 }
        }
      }
    },
    {
      name: "maya_save_scene",
      description: "Save the current Maya scene to a caller-provided .ma or .mb path.",
      inputSchema: pathInputSchema("Scene path to save.")
    },
    {
      name: "maya_backup_scene",
      description: "Create an explicit backup of the current scene at a caller-provided path.",
      inputSchema: pathInputSchema("Backup scene path to write.")
    },
    {
      name: "maya_import_asset",
      description: "Import a local FBX/OBJ/MA/MB asset into the MCP root group.",
      inputSchema: {
        type: "object",
        required: ["path"],
        additionalProperties: false,
        properties: {
          path: { type: "string", description: "Local asset path to import." },
          namespace: { type: "string", description: "Optional Maya namespace." },
          parentId: { type: "string", description: "Optional stable MCP parent id." }
        }
      }
    }
  ];

  if (options.enableRawPython) {
    tools.push({
      name: "maya_run_python",
      description:
        "Dangerous advanced tool: execute arbitrary Python in Maya. Only registered when explicitly enabled.",
      inputSchema: {
        type: "object",
        required: ["code"],
        additionalProperties: false,
        properties: {
          code: { type: "string", description: "Python source code to execute inside Maya." }
        }
      }
    });
  }

  return tools;
}

function pathInputSchema(description: string): JsonSchema {
  return {
    type: "object",
    required: ["path"],
    additionalProperties: false,
    properties: {
      path: { type: "string", description }
    }
  };
}

