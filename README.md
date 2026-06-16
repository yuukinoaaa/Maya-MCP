# Maya MCP

Maya MCP 是一个本地 stdio MCP server，用于让 Claude Code 等 MCP 客户端控制 Autodesk Maya 2025。第一版面向 Windows + Maya 2025，默认 Maya 路径为：

```powershell
D:\software\Maya2025\bin\maya.exe
```

## 功能

- 通过 stdio MCP 暴露 Maya 工具。
- 自动探测已有 Maya bridge，连接失败时启动 Maya 并临时注入 bridge。
- 临时注入不会修改用户 `Documents/maya` 配置。
- localhost bridge 使用随机 token。
- 支持结构化 JSON 场景计划，用稳定 id 增量创建、更新、删除对象。
- 支持截图、保存、显式备份、本地资产导入。
- `maya_run_python` 默认关闭，只有显式设置 `MAYA_MCP_ENABLE_RAW_PYTHON=1` 才注册。

## 安装

```powershell
npm install
npm run build
```

## Claude Code 配置

将 stdio 命令配置为当前项目构建后的 server：

```json
{
  "mcpServers": {
    "maya-mcp": {
      "command": "node",
      "args": ["c:\\Users\\yuukinoa\\Desktop\\mcp\\dist\\server.js"],
      "env": {
        "MAYA_MCP_MAYA_EXE": "D:\\software\\Maya2025\\bin\\maya.exe"
      }
    }
  }
}
```

如需开启危险的任意 Maya Python 执行工具，显式添加：

```json
{
  "MAYA_MCP_ENABLE_RAW_PYTHON": "1"
}
```

默认不要开启该开关。它允许模型在 Maya 进程内执行任意 Python，可能读写本机文件、删除场景对象或修改用户设置。

## 工具

- `maya_status`：查看 bridge 连接状态。
- `maya_launch`：连接已有 bridge，或启动 Maya 并注入 bridge。
- `maya_apply_scene_plan`：执行结构化场景计划。必须传 `outputDir`。
- `maya_capture_view`：保存当前视图 PNG。必须传 `outputPath`，返回图片内容和路径。
- `maya_save_scene`：保存当前场景。必须传 `path`。
- `maya_backup_scene`：显式备份当前场景。必须传 `path`。
- `maya_import_asset`：导入本地资产。必须传本地 `path`。
- `maya_run_python`：危险工具，默认不注册。

示例场景计划：

```json
{
  "outputDir": "C:\\Users\\yuukinoa\\Desktop\\maya-output",
  "plan": {
    "rootName": "Maya_MCP_Root",
    "operations": [
      {
        "op": "add",
        "id": "floor",
        "kind": "cube",
        "name": "Floor",
        "transform": {
          "translation": [0, -0.05, 0],
          "scale": [8, 0.1, 8]
        },
        "material": {
          "name": "mat_floor",
          "color": [0.2, 0.2, 0.22]
        }
      },
      {
        "op": "add",
        "id": "main_camera",
        "kind": "camera",
        "name": "Main_Camera",
        "transform": {
          "translation": [6, 4, 6],
          "rotation": [-30, 45, 0]
        }
      }
    ],
    "activeCameraId": "main_camera"
  }
}
```

## 验证

```powershell
npm test
npm run build
```

端到端 smoke test 会启动真实 Maya，并在结束后保留 Maya 打开：

```powershell
npm run build
npm run smoke -- C:\Users\yuukinoa\Desktop\maya-output
```

## GitHub 交付规则

第一版提交并推送到 `main` 分支：

```powershell
git push -u origin main
```

如果推送受网络代理影响，优先使用：

```powershell
git -c http.proxy=http://127.0.0.1:7897 -c https.proxy=http://127.0.0.1:7897 push -u origin main
```

如果 HTTP 代理失败且错误指向代理协议，再尝试：

```powershell
git -c http.proxy=socks5h://127.0.0.1:7897 -c https.proxy=socks5h://127.0.0.1:7897 push -u origin main
```

后续小版本提交到哪个分支由用户确认；大版本默认提交到 `main`。

