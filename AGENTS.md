# AGENTS.md

本文件为在本仓库工作的 AI 代理（Claude Code、Codex、Cursor 等）提供约定。

## 项目概览

**Mathlib** 是一个聚焦**初中数学**的本地题库与组卷 Web/桌面应用（基于 `wrong-notebook` 演进转型为纯题库系统，已移除错题本、错因分析与复习计划属性）：支持手动输入（粘贴外部大模型/Agent 生成的单题或多题 JSON 数据包并免 API 批量入库）、拍照/文字录入、KaTeX 公式与 SVG 矢量配图展示、知识点平铺检索、以及纯本地原题按题型与知识点配额组卷打印。

- 框架：Next.js 16（App Router）+ React 19 + TypeScript
- 样式：Tailwind CSS 4 + Radix UI（shadcn/ui 风格组件，见 `components.json`）
- 数据：Prisma 5 + SQLite（`DATABASE_URL`，开发默认 `file:./dev.db`；桌面端存于 `userData/data`）
- 运行模式：桌面打包版与本地发行版默认开启单用户免登录模式（`SINGLE_USER_MODE=true`、`NEXT_PUBLIC_SINGLE_USER=true`），打开直达首页，无需注册/登录
- 桌面壳：Electron（`packaging/desktop/main.js` + `electron-builder` + `electron-updater`），内置独立服务端，发布产物为 Windows 安装版与便携版 `.exe`
- AI：Gemini / OpenAI / Azure / Anthropic 及国产大模型预设（MiniMax、智谱 GLM、DeepSeek、Kimi），多提供商封装于 `src/lib/ai/`
- 测试：Vitest（单元、集成）、Playwright（E2E）

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `src/app/` | 页面与路由：主导航含首页录入（`/`）、题库（`/notebooks`）、知识点（`/tags`）、试卷（`/exams`）及详情/打印页；`src/app/api/` 为 API 路由 |
| `src/components/` | React 组件：录入区（`text-input-zone.tsx`、`package-import/`）、题库列表（`error-list.tsx`）、详情（`error-detail/`）、组卷（`exam/`）、设置（`settings/`）及 `ui/` 基础组件 |
| `src/lib/` | 业务逻辑与工具：`ai/`、`agent-prompt-template.ts`、`question-package-parser.ts`、`exam.ts`、`exam-print.ts`、`auth.ts`、`prisma.ts`、`logger.ts`、`api-errors.ts`、`translations.ts` 等 |
| `src/lib/tag-data/` | 初中数学标准知识点树数据（`math.ts` 为主） |
| `src/__tests__/unit`、`src/__tests__/integration` | Vitest 测试 |
| `e2e/` | Playwright 测试 |
| `prisma/` | `schema.prisma`、迁移、种子数据 |
| `scripts/` | CI、发版与数据脚本；`scripts/package/` 为安装包构建脚本 |
| `packaging/` | 启动器（`runtime/launcher.js`）、Windows 桌面端 Electron 壳（`desktop/`）等打包配置 |
| `doc/` | 项目文档（概览、操作流、安装包、发版、日志、Markdown、HTTPS 等） |

## 常用命令

```bash
npm ci --registry=https://registry.npmjs.org
npx prisma generate
npm run dev                 # 开发服务器（0.0.0.0:3000）
npm run lint                # 出现任何警告即失败
npm run test:unit
npm run test:integration
npm test                    # 全部 Vitest 测试
npm run test:coverage       # 覆盖率，低于 vitest.config.ts 中的阈值时失败
npm run test:e2e            # Playwright
bash scripts/ci.sh          # 完整 CI（要求 Node.js 22 及以上，含生产构建）
```

默认 registry 设为国内镜像（如 npmmirror）时，新发布的包下载很慢，镜像地址还会被写进 `package-lock.json`。安装或升级依赖时指定官方源（`--registry=https://registry.npmjs.org`，运行 `scripts/ci.sh` 时设置 `npm_config_registry`），提交前确认锁文件中没有 `npmmirror`。

## 语言

所有回复、代码注释和 commit message 使用简体中文。

## 代码规范

- TypeScript：避免 `any`，用 `unknown` 或具体类型；类型导入使用 `import type`。捕获的错误用 `@/lib/error-message` 的 `getErrorMessage` / `getApiErrorMessage` 取文本。
- Lint 必须零警告。确需忽略规则时，只在调用处用 `eslint-disable-next-line` 并写明原因（如 effect 中的数据请求），不要整文件关闭。
- React：组件需有 Props 类型；超过约 200 行的组件应拆分，子组件放在以页面或功能命名的目录（如 `src/components/settings/`、`error-detail/`、`package-import/`、`exam/`），可复用逻辑抽成 `src/lib/use-*.ts` hook。
- 导入顺序：React/Next → 第三方 → `@/components` → `@/lib` → types → styles。
- 路径别名 `@/` 指向 `src/`。
- API 错误使用 `@/lib/api-errors`；日志后端用 `@/lib/logger`，前端用 `@/lib/frontend-logger`，不要直接 `console.log`。
- 界面文本放在 `@/lib/translations.ts`，组件中用 `t.section.key`，缺省回退英文。中英文 key 必须一致（`translations.test.ts` 会检查）。
- 页面须同时适配 PC 和移动端（移动优先）。
- 修改 AI 调用时同步更新所有提供商（`gemini-provider.ts`、`openai-provider.ts`、`azure-provider.ts`、`anthropic-provider.ts`），提示词集中在 `prompts.ts` 与 `agent-prompt-template.ts`。
- MiniMax、智谱 GLM、DeepSeek、Kimi 等国产大模型官方渠道复用 `OpenAIProvider`，默认地址和模型集中在 `src/lib/ai/vendor-presets.ts`；新增渠道只需加预设并同步文档与测试。

## 安全

- 密钥与凭据放在 `.env` 或 `config/app-config.json`（均不入库），新增环境变量需同步 `.env.example`。
- 数据库访问使用 Prisma 参数化查询；校验所有用户输入（优先 zod），防范 XSS。
- 不在代码、日志或提交中写入 SSH 私钥、Portainer 令牌、API Key。

## 数据库

- 修改 `prisma/schema.prisma` 后使用正式迁移（`npx prisma migrate dev --name <名称>`），并提交 `prisma/migrations/`。
- 生产与桌面环境只执行增量迁移（`prisma migrate deploy`），迁移必须兼容已有数据。

## 测试

- 修改逻辑代码后运行 `npm run test:unit && npm run test:integration`；仅改文档、样式、注释时可跳过。
- 修改导出、导入或新增需要备份的字段和表时，同步更新 `src/app/api/export`、`src/app/api/import` 与 `src/__tests__/integration/data-backup.test.ts`。
- 测试失败先修复再重跑；不要为通过测试而删除或弱化断言。
- 除非用户要求或运行完整 CI，不主动执行 `npm run build`。

## Git 与提交

- `main` 为公开主线，禁止反向合并私有部署分支。向 GitHub 推送前运行 `python3 scripts/check-public-history.py <待推送引用>`；每个工作副本用 `git config core.hooksPath .githooks` 启用上传前检查。
- 分支边界、检查和公开发布流程见 `doc/BRANCH_WORKFLOW.md`。
- 向 GitHub 推送前展示 `git status` 与拟推送的 `git diff`，经用户确认后再执行 `git push`（包括分支、标签和历史重写）。本地 `git add` / `git commit` 无需单独确认。
- 版本采用语义化版本（如 `v1.0`、`v1.0.1`；预发布可使用 `-n` 后缀），正式版标签必须由用户确认后才能创建和推送；`.github/workflows/packages.yml` 仅构建并发布 Windows 桌面端（NSIS 安装包与便携版）。详见 `doc/release-guide.md`。
- 提交信息格式：`<type>: <中文描述>`，type 取 feat / fix / docs / style / refactor / test / chore / ci。
- 提交信息中不添加 AI 署名。
- 按功能拆分提交：一次任务包含多个相互独立的需求时，每个需求单独提交；同一需求涉及多个可独立交付的部分时也逐个提交。每个提交都应能独立通过测试，并包含该功能对应的测试与文档改动；无关的格式化、重构不要混入功能提交。

## 文档同步

- 仅维护中文版 `README.md` 与 `doc/` 文档；功能、配置项、打包方式或默认值变化时，以桌面 Release 产物真实行为为准同步更新 `README.md` 与受影响的 `doc/` 页面。

## 临时文件

临时脚本、日志、截图等放到 `mktemp -d` 创建的系统临时目录，不要留在仓库根目录或家目录。
