# 外部 Agent 批量导题说明

> 说明：Mathlib v1.0.0 桌面端已内置更直观的零配置方案——在首页 **「手动输入」** 点击 **「复制通用 Agent 提示词」**，配合任意大模型网页端即可直接生成单题/多题 JSON 并粘贴一键入库，**无需配置 API Key 或部署服务端脚本**。

对于通过自动化脚本或本地服务对接的场景，仓库中仍保留 `/api/openclaw/batch-upload` 接口及 `OPENCLAW_API_KEY` 鉴权支持（实现见 `src/app/api/openclaw/batch-upload/`）。
