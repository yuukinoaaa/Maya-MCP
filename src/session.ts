import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import type { MayaMcpConfig } from "./config.js";

export type SessionRecord = {
  host: string;
  port: number;
  token: string;
  pid?: number;
  mayaVersion?: string;
};

export type MayaLaunchPlanInput = {
  mayaExe: string;
  bridgeScriptPath: string;
  tempScriptDir: string;
  sessionFile: string;
  token: string;
  existingMayaScriptPath?: string;
  enableRawPython?: boolean;
};

export type MayaLaunchPlan = {
  command: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  bootstrapPythonPath: string;
  bootstrapPythonSource: string;
  bootstrapMelPath: string;
  bootstrapMelSource: string;
};

export type MayaBridgeClient = {
  ping(): Promise<unknown>;
  call<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T>;
};

export type MayaSessionStatus = {
  connected: boolean;
  session?: SessionRecord;
  error?: string;
};

export class MayaSessionManager {
  private child: ChildProcess | undefined;

  constructor(
    private readonly config: MayaMcpConfig,
    private readonly clientFactory: (record: SessionRecord) => MayaBridgeClient
  ) {}

  async status(): Promise<MayaSessionStatus> {
    const record = await this.readSessionRecord();
    if (!record) {
      return { connected: false, error: "No Maya bridge session file found." };
    }

    try {
      await this.clientFactory(record).ping();
      return { connected: true, session: record };
    } catch (error) {
      return {
        connected: false,
        session: record,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  async launch(): Promise<MayaSessionStatus> {
    const current = await this.status();
    if (current.connected) {
      return current;
    }

    await fs.mkdir(this.config.sessionDir, { recursive: true });
    const tempScriptDir = path.join(this.config.sessionDir, `scripts-${Date.now()}`);
    await fs.mkdir(tempScriptDir, { recursive: true });

    const plan = buildMayaLaunchPlan({
      mayaExe: this.config.mayaExe,
      bridgeScriptPath: this.config.bridgeScriptPath,
      tempScriptDir,
      sessionFile: this.config.sessionFile,
      token: createSessionToken(),
      existingMayaScriptPath: process.env.MAYA_SCRIPT_PATH,
      enableRawPython: this.config.enableRawPython
    });

    await fs.writeFile(plan.bootstrapPythonPath, plan.bootstrapPythonSource, "utf8");
    await fs.writeFile(plan.bootstrapMelPath, plan.bootstrapMelSource, "utf8");
    this.child = spawn(plan.command, plan.args, {
      env: plan.env,
      detached: true,
      stdio: "ignore",
      windowsHide: true
    });
    this.child.unref();

    return this.waitForBridge(120_000);
  }

  async bridge(): Promise<MayaBridgeClient> {
    const status = await this.status();
    if (status.connected && status.session) {
      return this.clientFactory(status.session);
    }
    const launched = await this.launch();
    if (!launched.connected || !launched.session) {
      throw new Error(launched.error || "Maya bridge did not become ready.");
    }
    return this.clientFactory(launched.session);
  }

  private async waitForBridge(timeoutMs: number): Promise<MayaSessionStatus> {
    const started = Date.now();
    let lastError = "Timed out waiting for Maya bridge.";
    while (Date.now() - started < timeoutMs) {
      const status = await this.status();
      if (status.connected) {
        return status;
      }
      if (status.error) {
        lastError = status.error;
      }
      await delay(1_000);
    }
    return { connected: false, error: lastError };
  }

  private async readSessionRecord(): Promise<SessionRecord | undefined> {
    try {
      const text = await fs.readFile(this.config.sessionFile, "utf8");
      return parseSessionRecord(JSON.parse(text));
    } catch {
      return undefined;
    }
  }
}

export function createSessionToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function parseSessionRecord(value: unknown): SessionRecord {
  if (!value || typeof value !== "object") {
    throw new Error("Invalid Maya bridge session record.");
  }
  const record = value as Partial<SessionRecord>;
  if (
    typeof record.host !== "string" ||
    typeof record.port !== "number" ||
    !Number.isInteger(record.port) ||
    record.port <= 0 ||
    typeof record.token !== "string" ||
    record.token.length === 0
  ) {
    throw new Error("Invalid Maya bridge session record.");
  }
  return {
    host: record.host,
    port: record.port,
    token: record.token,
    pid: typeof record.pid === "number" ? record.pid : undefined,
    mayaVersion: typeof record.mayaVersion === "string" ? record.mayaVersion : undefined
  };
}

export function buildMayaLaunchPlan(input: MayaLaunchPlanInput): MayaLaunchPlan {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    MAYA_MCP_BRIDGE_SCRIPT: input.bridgeScriptPath,
    MAYA_MCP_BRIDGE_TOKEN: input.token,
    MAYA_MCP_BRIDGE_PORT: "0",
    MAYA_MCP_SESSION_FILE: input.sessionFile,
    MAYA_MCP_ENABLE_RAW_PYTHON: input.enableRawPython ? "1" : "0",
    MAYA_SCRIPT_PATH: input.existingMayaScriptPath
  };

  const bootstrapPythonPath = path.join(input.tempScriptDir, "mayaMcpBootstrap.py");
  const bootstrapMelPath = path.join(input.tempScriptDir, "mayaMcpBootstrap.mel");

  const bootstrapPythonSource = [
    "import importlib.util",
    "import os",
    "import sys",
    "",
    "bridge_path = os.environ.get('MAYA_MCP_BRIDGE_SCRIPT')",
    "if bridge_path:",
    "    bridge_dir = os.path.dirname(bridge_path)",
    "    if bridge_dir and bridge_dir not in sys.path:",
    "        sys.path.insert(0, bridge_dir)",
    "    spec = importlib.util.spec_from_file_location('maya_bridge', bridge_path)",
    "    maya_bridge = importlib.util.module_from_spec(spec)",
    "    sys.modules['maya_bridge'] = maya_bridge",
    "    spec.loader.exec_module(maya_bridge)",
    "    maya_bridge.start_from_env()",
    ""
  ].join("\n");

  const bootstrapMelSource = `python("exec(open(r'${pythonSingleQuotedPath(
    bootstrapPythonPath
  )}', 'r', encoding='utf-8').read())");\n`;

  return {
    command: input.mayaExe,
    args: ["-script", bootstrapMelPath],
    env,
    bootstrapPythonPath,
    bootstrapPythonSource,
    bootstrapMelPath,
    bootstrapMelSource
  };
}

function pythonSingleQuotedPath(value: string): string {
  return value.replace(/\\/g, "/").replace(/'/g, "\\'");
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
