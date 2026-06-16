from __future__ import annotations

import contextlib
import io
import json
import os
import pathlib
import shutil
import socket
import threading
import traceback
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Callable, Dict, Iterable, Optional


JsonDict = Dict[str, Any]


@dataclass
class BridgeState:
    token: str
    raw_python_enabled: bool
    dispatcher: Callable[[str, JsonDict], Any]


def handle_rpc_request(state: BridgeState, request: JsonDict) -> JsonDict:
    if request.get("token") != state.token:
        return error_response("unauthorized", "Invalid Maya MCP token.")

    method = request.get("method")
    params = request.get("params") or {}
    if not isinstance(method, str) or not method:
        return error_response("bad_request", "RPC method is required.")
    if not isinstance(params, dict):
        return error_response("bad_request", "RPC params must be an object.")
    if method == "run_python" and not state.raw_python_enabled:
        return error_response(
            "raw_python_disabled",
            "Raw Maya Python execution is disabled. Set MAYA_MCP_ENABLE_RAW_PYTHON=1 to enable it.",
        )

    try:
        return {"ok": True, "result": state.dispatcher(method, params)}
    except Exception as exc:  # pragma: no cover - exercised inside Maya smoke tests
        return error_response("maya_error", str(exc), traceback.format_exc())


def error_response(code: str, message: str, details: Optional[str] = None) -> JsonDict:
    error = {"code": code, "message": message}
    if details:
        error["details"] = details
    return {"ok": False, "error": error}


@contextlib.contextmanager
def undo_chunk(cmds: Any):
    cmds.undoInfo(openChunk=True)
    try:
        yield
    except Exception:
        cmds.undoInfo(closeChunk=True)
        cmds.undo()
        raise
    else:
        cmds.undoInfo(closeChunk=True)


def validate_scene_plan(plan: JsonDict) -> JsonDict:
    if not isinstance(plan, dict):
        raise ValueError("Scene plan must be an object.")
    operations = plan.get("operations")
    if not isinstance(operations, list) or not operations:
        raise ValueError("Scene plan must include a non-empty operations list.")
    for index, operation in enumerate(operations):
        if not isinstance(operation, dict):
            raise ValueError(f"Operation {index} must be an object.")
        if operation.get("op") not in {"add", "update", "delete"}:
            raise ValueError(f"Operation {index} has unsupported op.")
        if not isinstance(operation.get("id"), str) or not operation["id"]:
            raise ValueError(f"Operation {index} must include a stable id.")
    return plan


def start_from_env() -> None:
    token = os.environ.get("MAYA_MCP_BRIDGE_TOKEN")
    if not token:
        raise RuntimeError("MAYA_MCP_BRIDGE_TOKEN is required.")

    port = int(os.environ.get("MAYA_MCP_BRIDGE_PORT", "0"))
    session_file = os.environ.get("MAYA_MCP_SESSION_FILE")
    raw_python_enabled = os.environ.get("MAYA_MCP_ENABLE_RAW_PYTHON") == "1"
    start_server(token, port, session_file, raw_python_enabled)


def start_server(
    token: str,
    port: int = 0,
    session_file: Optional[str] = None,
    raw_python_enabled: bool = False,
) -> ThreadingHTTPServer:
    state = BridgeState(
        token=token,
        raw_python_enabled=raw_python_enabled,
        dispatcher=lambda method, params: run_on_maya_main_thread(dispatch_method, method, params),
    )
    server = ThreadingHTTPServer(("127.0.0.1", port), _make_handler(state))
    actual_port = int(server.server_address[1])

    if session_file:
        pathlib.Path(session_file).parent.mkdir(parents=True, exist_ok=True)
        pathlib.Path(session_file).write_text(
            json.dumps(
                {
                    "host": "127.0.0.1",
                    "port": actual_port,
                    "token": token,
                    "pid": os.getpid(),
                    "mayaVersion": maya_version(),
                },
                ensure_ascii=False,
                indent=2,
            ),
            encoding="utf-8",
        )

    thread = threading.Thread(target=server.serve_forever, name="MayaMCPBridge", daemon=True)
    thread.start()
    return server


def _make_handler(state: BridgeState):
    class MayaMcpHandler(BaseHTTPRequestHandler):
        def do_POST(self):  # noqa: N802 - stdlib handler API
            if self.path != "/rpc":
                self._write_json(404, error_response("not_found", "Unknown endpoint."))
                return

            length = int(self.headers.get("content-length", "0"))
            raw_body = self.rfile.read(length)
            try:
                payload = json.loads(raw_body.decode("utf-8"))
            except Exception:
                self._write_json(400, error_response("bad_json", "Request body must be JSON."))
                return

            response = handle_rpc_request(state, payload)
            self._write_json(200, response)

        def log_message(self, format, *args):  # noqa: A002 - stdlib signature
            return

        def _write_json(self, status: int, payload: JsonDict):
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("content-type", "application/json; charset=utf-8")
            self.send_header("content-length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    return MayaMcpHandler


def run_on_maya_main_thread(func: Callable[..., Any], *args, **kwargs) -> Any:
    try:
        import maya.utils  # type: ignore

        return maya.utils.executeInMainThreadWithResult(func, *args, **kwargs)
    except ImportError:
        return func(*args, **kwargs)


def dispatch_method(method: str, params: JsonDict) -> Any:
    if method == "ping":
        return {"ok": True, "mayaVersion": maya_version()}
    if method == "apply_scene_plan":
        return apply_scene_plan(params)
    if method == "capture_view":
        return capture_view(params)
    if method == "save_scene":
        return save_scene(params)
    if method == "backup_scene":
        return backup_scene(params)
    if method == "import_asset":
        return import_asset(params)
    if method == "run_python":
        return run_python(params)
    raise ValueError(f"Unknown method: {method}")


def apply_scene_plan(params: JsonDict) -> JsonDict:
    output_dir = require_path(params, "outputDir")
    pathlib.Path(output_dir).mkdir(parents=True, exist_ok=True)
    plan = validate_scene_plan(params.get("plan"))
    cmds = maya_cmds()

    with undo_chunk(cmds):
        root = ensure_root_group(cmds, plan.get("rootName") or "Maya_MCP_Root")
        results = []
        for operation in plan["operations"]:
            results.append(apply_operation(cmds, root, operation))
        if plan.get("activeCameraId"):
            camera = find_node_by_id(cmds, plan["activeCameraId"])
            if camera:
                try:
                    cmds.lookThru(camera)
                except Exception:
                    pass

    screenshot_path = str(pathlib.Path(output_dir) / "maya-mcp-scene.png")
    screenshot = capture_view({"outputPath": screenshot_path})

    return {
        "root": root,
        "operationsApplied": len(results),
        "results": results,
        "summary": summarize_root(cmds, root),
        "screenshot": screenshot,
    }


def apply_operation(cmds: Any, root: str, operation: JsonDict) -> JsonDict:
    op = operation["op"]
    stable_id = operation["id"]

    if op == "delete":
        existing = find_node_by_id(cmds, stable_id)
        if existing:
            cmds.delete(existing)
        return {"op": op, "id": stable_id, "deleted": bool(existing)}

    existing = find_node_by_id(cmds, stable_id)
    if op == "add":
        if existing:
            node = existing
        else:
            node = create_node(cmds, operation)
            ensure_mcp_id(cmds, node, stable_id)
            parent_node(cmds, node, root)
    elif op == "update":
        if not existing:
            raise ValueError(f"Cannot update missing MCP node id: {stable_id}")
        node = existing
    else:
        raise ValueError(f"Unsupported operation: {op}")

    if operation.get("name"):
        node = cmds.rename(node, operation["name"])
        ensure_mcp_id(cmds, node, stable_id)
    if operation.get("parentId"):
        parent = find_node_by_id(cmds, operation["parentId"])
        if not parent:
            raise ValueError(f"Missing parent MCP node id: {operation['parentId']}")
        parent_node(cmds, node, parent)
    apply_transform(cmds, node, operation.get("transform") or {})
    if operation.get("material"):
        apply_material(cmds, node, operation["material"])
    return {"op": op, "id": stable_id, "node": node}


def create_node(cmds: Any, operation: JsonDict) -> str:
    kind = operation.get("kind")
    name = operation.get("name") or operation["id"]
    if kind == "cube":
        return cmds.polyCube(name=name)[0]
    if kind == "sphere":
        return cmds.polySphere(name=name)[0]
    if kind == "cylinder":
        return cmds.polyCylinder(name=name)[0]
    if kind == "cone":
        return cmds.polyCone(name=name)[0]
    if kind == "plane":
        return cmds.polyPlane(name=name)[0]
    if kind == "group":
        return cmds.group(empty=True, name=name)
    if kind == "locator":
        return cmds.spaceLocator(name=name)[0]
    if kind == "camera":
        return cmds.camera(name=name)[0]
    if kind == "pointLight":
        shape = cmds.pointLight(name=name)
        return cmds.listRelatives(shape, parent=True)[0]
    if kind == "directionalLight":
        shape = cmds.directionalLight(name=name)
        return cmds.listRelatives(shape, parent=True)[0]
    if kind == "spotLight":
        shape = cmds.spotLight(name=name)
        return cmds.listRelatives(shape, parent=True)[0]
    if kind == "asset":
        asset_path = require_path(operation, "assetPath")
        imported = import_asset({"path": asset_path})
        nodes = imported.get("nodes") or []
        if not nodes:
            raise ValueError(f"Asset import produced no nodes: {asset_path}")
        return nodes[0]
    raise ValueError(f"Unsupported node kind: {kind}")


def ensure_root_group(cmds: Any, root_name: str) -> str:
    if cmds.objExists(root_name):
        return root_name
    return cmds.group(empty=True, name=root_name)


def ensure_mcp_id(cmds: Any, node: str, stable_id: str) -> None:
    if not cmds.attributeQuery("mcpId", node=node, exists=True):
        cmds.addAttr(node, longName="mcpId", dataType="string")
    cmds.setAttr(f"{node}.mcpId", stable_id, type="string")


def find_node_by_id(cmds: Any, stable_id: str) -> Optional[str]:
    for node in cmds.ls(transforms=True) or []:
        try:
            if cmds.attributeQuery("mcpId", node=node, exists=True) and cmds.getAttr(
                f"{node}.mcpId"
            ) == stable_id:
                return node
        except Exception:
            continue
    return None


def parent_node(cmds: Any, node: str, parent: str) -> None:
    current_parent = cmds.listRelatives(node, parent=True) or []
    if current_parent and current_parent[0] == parent:
        return
    cmds.parent(node, parent)


def apply_transform(cmds: Any, node: str, transform: JsonDict) -> None:
    if "translation" in transform:
        cmds.setAttr(f"{node}.translate", *transform["translation"], type="double3")
    if "rotation" in transform:
        cmds.setAttr(f"{node}.rotate", *transform["rotation"], type="double3")
    if "scale" in transform:
        cmds.setAttr(f"{node}.scale", *transform["scale"], type="double3")


def apply_material(cmds: Any, node: str, material: JsonDict) -> None:
    name = material.get("name") or f"mat_{node}"
    if cmds.objExists(name):
        shader = name
    else:
        shader = cmds.shadingNode("lambert", asShader=True, name=name)
    shading_group = f"{shader}SG"
    if not cmds.objExists(shading_group):
        shading_group = cmds.sets(renderable=True, noSurfaceShader=True, empty=True, name=shading_group)
        cmds.connectAttr(f"{shader}.outColor", f"{shading_group}.surfaceShader", force=True)
    if material.get("color"):
        cmds.setAttr(f"{shader}.color", *material["color"][:3], type="double3")
    if material.get("transparency") is not None:
        value = float(material["transparency"])
        cmds.setAttr(f"{shader}.transparency", value, value, value, type="double3")
    cmds.sets(node, edit=True, forceElement=shading_group)


def capture_view(params: JsonDict) -> JsonDict:
    output_path = require_path(params, "outputPath")
    width = int(params.get("width") or 1280)
    height = int(params.get("height") or 720)
    pathlib.Path(output_path).parent.mkdir(parents=True, exist_ok=True)
    cmds = maya_cmds()

    try:
        cmds.refresh(currentView=True, fileExtension="png", filename=output_path)
    except Exception:
        cmds.playblast(
            completeFilename=output_path,
            forceOverwrite=True,
            format="image",
            widthHeight=(width, height),
            showOrnaments=True,
            viewer=False,
            percent=100,
            compression="png",
        )
    return {"outputPath": output_path, "width": width, "height": height}


def save_scene(params: JsonDict) -> JsonDict:
    path = require_path(params, "path")
    pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True)
    cmds = maya_cmds()
    cmds.file(rename=path)
    cmds.file(save=True, type=scene_file_type(path))
    return {"path": path}


def backup_scene(params: JsonDict) -> JsonDict:
    path = require_path(params, "path")
    pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True)
    cmds = maya_cmds()
    current = cmds.file(query=True, sceneName=True)
    if current and pathlib.Path(current).exists():
        shutil.copy2(current, path)
    else:
        previous_name = current
        cmds.file(rename=path)
        cmds.file(save=True, type=scene_file_type(path))
        if previous_name:
            cmds.file(rename=previous_name)
    return {"path": path}


def import_asset(params: JsonDict) -> JsonDict:
    path = require_path(params, "path")
    if not pathlib.Path(path).exists():
        raise ValueError(f"Asset path does not exist: {path}")
    cmds = maya_cmds()
    before = set(cmds.ls(long=True) or [])
    kwargs = {"i": True, "returnNewNodes": True, "ignoreVersion": True}
    if params.get("namespace"):
        kwargs["namespace"] = params["namespace"]
    new_nodes = cmds.file(path, **kwargs) or []
    if not new_nodes:
        after = set(cmds.ls(long=True) or [])
        new_nodes = sorted(after - before)
    root = ensure_root_group(cmds, "Maya_MCP_Root")
    for node in list_transforms(cmds, new_nodes):
        try:
            parent_node(cmds, node, root)
        except Exception:
            pass
    return {"path": path, "nodes": new_nodes}


def run_python(params: JsonDict) -> JsonDict:
    code = params.get("code")
    if not isinstance(code, str) or not code:
        raise ValueError("code is required.")
    stdout = io.StringIO()
    namespace = {"__name__": "__maya_mcp_exec__"}
    with contextlib.redirect_stdout(stdout):
        exec(code, namespace, namespace)
    return {"stdout": stdout.getvalue()}


def summarize_root(cmds: Any, root: str) -> JsonDict:
    descendants = cmds.listRelatives(root, allDescendents=True, fullPath=False) or []
    direct_children = cmds.listRelatives(root, children=True, fullPath=False) or []
    return {
        "directChildren": direct_children,
        "descendantCount": len(descendants),
    }


def list_transforms(cmds: Any, nodes: Iterable[str]) -> Iterable[str]:
    for node in nodes:
        try:
            if cmds.objectType(node, isType="transform"):
                yield node
        except Exception:
            continue


def scene_file_type(path: str) -> str:
    return "mayaAscii" if path.lower().endswith(".ma") else "mayaBinary"


def require_path(values: JsonDict, key: str) -> str:
    value = values.get(key)
    if not isinstance(value, str) or not value:
        raise ValueError(f"{key} is required.")
    return value


def maya_cmds() -> Any:
    import maya.cmds as cmds  # type: ignore

    return cmds


def maya_version() -> str:
    try:
        import maya.cmds as cmds  # type: ignore

        return str(cmds.about(version=True))
    except Exception:
        return "unknown"
