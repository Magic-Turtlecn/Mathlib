# AI 模型配置（可选）

如果采用首页默认的「手动输入 + 外部大模型网页端（如 DeepSeek）」录入题包，并与「试卷」页的纯本地原题组卷配合使用，**可以完全不配置内置 AI**。

仅当需要使用软件内置的「拍照上传识别」「直接输入普通文本 AI 解题」「AI 重新生成解答」「AI 修复 LaTeX」或「AI 重新识别标签」功能时，才需要在「设置 → AI 提供商」中填写 API Key。

## 配置步骤

1. 点击右上角设置图标，切换到 **「AI 提供商」** 标签页。
2. 选择服务商，填写 API Key、接口地址和模型或部署名称。
3. 点击「测试连接」确认文本生成或图像识别能力可用。
4. 点击「保存 AI 设置」，配置立即生效并写入 `config/app-config.json`。

## 支持的提供商与默认参数

| 提供商 | 必需参数 | 默认地址与代码预设模型 |
| --- | --- | --- |
| MiniMax | API Key | `https://api.minimax.cn/v1` / `MiniMax-M3.1-Flash` |
| 智谱 GLM | API Key | `https://open.bigmodel.cn/api/paas/v4` / `glm-5.3-flash` |
| DeepSeek | API Key | `https://api.deepseek.com` / `deepseek-flash` |
| Kimi | API Key | `https://api.moonshot.cn/v1` / `kimi-k3` |
| Anthropic 或兼容接口 | API Key、模型 | `https://api.anthropic.com` / `claude-sonnet-5-5` |
| Azure OpenAI | API Key、Endpoint、部署名称 | API 版本默认 `2024-02-15-preview` |
| OpenAI 或兼容接口 | API Key、模型 | 支持多实例配置与自定义 Base URL |
| Gemini | API Key、模型 | 官方 Gemini API |

## 环境变量

基础选择使用 `AI_PROVIDER`（默认 `minimax`）。网页设置保存过的字段优先于环境变量。需要代理时可通过 `HTTP_PROXY` / `HTTPS_PROXY` 配置。

实现入口：[配置读取](https://github.com/Magic-Turtlecn/Mathlib/blob/main/src/lib/config.ts) · [提供商选择](https://github.com/Magic-Turtlecn/Mathlib/blob/main/src/lib/ai/index.ts) · [厂商预设](https://github.com/Magic-Turtlecn/Mathlib/blob/main/src/lib/ai/vendor-presets.ts) · [提示词](https://github.com/Magic-Turtlecn/Mathlib/blob/main/src/lib/ai/prompts.ts)。
