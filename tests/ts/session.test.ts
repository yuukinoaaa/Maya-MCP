import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildMayaLaunchPlan,
  createSessionToken,
  parseSessionRecord
} from "../../src/session.js";

describe("Maya session launch planning", () => {
  it("builds a temporary script injection without editing user Maya config", () => {
    const tempScriptDir = "C:/tmp/maya-mcp/session-1/scripts";
    const plan = buildMayaLaunchPlan({
      mayaExe: "D:/software/Maya2025/bin/maya.exe",
      bridgeScriptPath: "C:/repo/maya/maya_bridge.py",
      tempScriptDir,
      sessionFile: "C:/tmp/maya-mcp/session.json",
      token: "secret-token",
      existingMayaScriptPath: "C:/Users/example/Documents/maya/scripts"
    });

    expect(plan.command).toBe("D:/software/Maya2025/bin/maya.exe");
    expect(plan.args).toEqual(["-script", path.join(tempScriptDir, "mayaMcpBootstrap.mel")]);
    expect(plan.bootstrapPythonPath).toBe(path.join(tempScriptDir, "mayaMcpBootstrap.py"));
    expect(plan.bootstrapMelPath).toBe(path.join(tempScriptDir, "mayaMcpBootstrap.mel"));
    expect(plan.env.MAYA_MCP_BRIDGE_SCRIPT).toBe("C:/repo/maya/maya_bridge.py");
    expect(plan.env.MAYA_MCP_SESSION_FILE).toBe("C:/tmp/maya-mcp/session.json");
    expect(plan.env.MAYA_MCP_BRIDGE_TOKEN).toBe("secret-token");
    expect(plan.env.MAYA_SCRIPT_PATH).toBe("C:/Users/example/Documents/maya/scripts");
    expect(plan.bootstrapPythonSource).toContain("sys.modules['maya_bridge'] = maya_bridge");
    expect(plan.bootstrapPythonSource).toContain("maya_bridge.start_from_env()");
    expect(plan.bootstrapMelSource).toContain("mayaMcpBootstrap.py");
  });

  it("generates non-empty unique session tokens", () => {
    const first = createSessionToken();
    const second = createSessionToken();

    expect(first).toHaveLength(64);
    expect(second).toHaveLength(64);
    expect(first).not.toBe(second);
  });

  it("parses valid bridge session records and rejects incomplete records", () => {
    expect(
      parseSessionRecord({
        host: "127.0.0.1",
        port: 49152,
        token: "secret",
        pid: 1234
      })
    ).toEqual({
      host: "127.0.0.1",
      port: 49152,
      token: "secret",
      pid: 1234
    });

    expect(() => parseSessionRecord({ port: 49152, token: "secret" })).toThrow(
      /session record/
    );
  });
});
