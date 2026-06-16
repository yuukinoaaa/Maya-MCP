# Contributing

## 分支规则

- 第一版提交到 `main`。
- 大版本默认提交到 `main`。
- 小版本必须先由用户确认目标分支。
- 不在未确认的情况下创建或推送额外远端分支。

## 本地验证

每次提交前运行：

```powershell
npm test
npm run build
```

涉及 Maya bridge、启动注入或场景计划执行的改动，还要运行真实 Maya smoke test：

```powershell
npm run smoke -- <outputDir>
```

smoke test 默认保留 Maya 打开，便于人工检查生成场景。

## 安全边界

- `maya_run_python` 必须保持默认关闭。
- bridge 只监听 `127.0.0.1`。
- bridge 请求必须校验随机 token。
- 不允许自动下载联网资产。
- 所有保存文件的工具都必须要求调用方显式传入路径。

