import importlib.util
import pathlib
import sys
import unittest


ROOT = pathlib.Path(__file__).resolve().parents[2]
BRIDGE_PATH = ROOT / "maya" / "maya_bridge.py"


def load_bridge():
    spec = importlib.util.spec_from_file_location("maya_bridge", BRIDGE_PATH)
    module = importlib.util.module_from_spec(spec)
    sys.modules["maya_bridge"] = module
    assert spec.loader is not None
    spec.loader.exec_module(module)
    return module


class FakeCmds:
    def __init__(self):
        self.calls = []

    def undoInfo(self, **kwargs):
        self.calls.append(("undoInfo", kwargs))

    def undo(self):
        self.calls.append(("undo", {}))


class MayaBridgeTests(unittest.TestCase):
    def test_rpc_rejects_invalid_token(self):
        bridge = load_bridge()
        state = bridge.BridgeState(
            token="secret",
            raw_python_enabled=False,
            dispatcher=lambda method, params: {"method": method, "params": params},
        )

        result = bridge.handle_rpc_request(
            state, {"token": "wrong", "method": "ping", "params": {}}
        )

        self.assertFalse(result["ok"])
        self.assertEqual(result["error"]["code"], "unauthorized")

    def test_raw_python_is_disabled_unless_enabled(self):
        bridge = load_bridge()
        state = bridge.BridgeState(
            token="secret",
            raw_python_enabled=False,
            dispatcher=lambda method, params: {"method": method, "params": params},
        )

        result = bridge.handle_rpc_request(
            state,
            {
                "token": "secret",
                "method": "run_python",
                "params": {"code": "1 + 1"},
            },
        )

        self.assertFalse(result["ok"])
        self.assertEqual(result["error"]["code"], "raw_python_disabled")

    def test_undo_chunk_rolls_back_on_exception(self):
        bridge = load_bridge()
        fake_cmds = FakeCmds()

        with self.assertRaises(RuntimeError):
            with bridge.undo_chunk(fake_cmds):
                raise RuntimeError("boom")

        self.assertEqual(fake_cmds.calls[0], ("undoInfo", {"openChunk": True}))
        self.assertEqual(fake_cmds.calls[1], ("undoInfo", {"closeChunk": True}))
        self.assertEqual(fake_cmds.calls[2], ("undo", {}))

    def test_scene_plan_requires_operations_list(self):
        bridge = load_bridge()

        with self.assertRaisesRegex(ValueError, "operations"):
            bridge.validate_scene_plan({"rootName": "Maya_MCP_Root"})


if __name__ == "__main__":
    unittest.main()
