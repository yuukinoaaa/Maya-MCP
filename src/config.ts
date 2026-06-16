import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_MAYA_EXE = "D:\\software\\Maya2025\\bin\\maya.exe";

export type MayaMcpConfig = {
  mayaExe: string;
  bridgeScriptPath: string;
  sessionDir: string;
  sessionFile: string;
  enableRawPython: boolean;
};

export function readConfig(env: NodeJS.ProcessEnv = process.env): MayaMcpConfig {
  const sessionDir = env.MAYA_MCP_SESSION_DIR || path.join(os.tmpdir(), "maya-mcp");
  const bridgeScriptPath =
    env.MAYA_MCP_BRIDGE_SCRIPT || path.resolve(projectRoot(), "maya", "maya_bridge.py");

  return {
    mayaExe: env.MAYA_MCP_MAYA_EXE || DEFAULT_MAYA_EXE,
    bridgeScriptPath,
    sessionDir,
    sessionFile: env.MAYA_MCP_SESSION_FILE || path.join(sessionDir, "session.json"),
    enableRawPython: env.MAYA_MCP_ENABLE_RAW_PYTHON === "1"
  };
}

export function projectRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..");
}

