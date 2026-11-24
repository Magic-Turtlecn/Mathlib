# Mathlib — 项目概览（v1.0.0）

> 纯本地、免登录的初中数学题库与组卷系统。
> 版本: 1.0.0 | 框架: Next.js 16 (App Router) + React 19 | 桌面端: Electron 42 | 数据库: SQLite + Prisma 5.22

---

## 技术栈

| 类别 | 技术 |
| --- | --- |
| 框架 | Next.js 16 (App Router) + React 19 + TypeScript (strict) |
| 桌面壳 | Electron (`packaging/desktop/main.js`) + `electron-builder` + `electron-updater` |
| 数据存储 | SQLite + Prisma ORM 5.22 |
| 样式与公式 | Tailwind CSS 4 + Radix UI (shadcn/ui) + KaTeX (`react-markdown` + `rehype-katex`) |
| 认证模式 | 单用户免登录默认开启（`SINGLE_USER_MODE=true`、`NEXT_PUBLIC_SINGLE_USER=true`）；底层保留 NextAuth v4 会话适配 |
| AI 服务（可选） | Gemini / OpenAI / Azure / Anthropic / MiniMax / 智谱 GLM / DeepSeek / Kimi |
| 测试 | Vitest（单元与集成测试）+ Playwright（E2E 测试） |

---

## 核心页面与目录结构

```text
Mathlib/
├── src/
│   ├── app/
│   │   ├── page.tsx                  # 首页「录入」：默认手动输入（题包免 API 入库）/ 拍照上传 / 直接录入
│   │   ├── notebooks/                # 「题库」页：题目平铺卡片、多维筛选、6 位 ID 定位、导出打印
│   │   ├── tags/page.tsx             # 「知识点」页：初中数学知识树、模糊搜索、按标签查看题目
│   │   ├── exams/                    # 「试卷」页：新建试卷、抽题规则蓝图、原题组卷、打印与 HTML 导出
│   │   ├── error-items/[id]/page.tsx # 题目详情页：题干、SVG 配图与选项、答案、解析、笔记、修复 LaTeX
│   │   ├── print-preview/page.tsx    # 题库筛选结果打印预览
│   │   └── api/                      # Next.js API 路由（error-items、exams、tags、settings、analyze 等）
│   ├── components/
│   │   ├── app-shell.tsx             # 全局导航（录入 · 题库 · 知识点 · 试卷 + 设置入口）
│   │   ├── home-hero.tsx             # 首页欢迎卡片与题库/试卷快捷统计
│   │   ├── text-input-zone.tsx       # 手动输入区：通用 Agent 提示词复制 + JSON 题包自动解析
│   │   ├── package-import/           # 单题/多题 JSON 题包预览、编辑、反选与一键批量入库
│   │   ├── direct-text-editor.tsx    # 纯手工直接录入表单
│   │   ├── upload-zone.tsx           # 拍照/拖拽/剪贴板/截图上传与裁剪、多题框选
│   │   ├── error-list.tsx            # 题库筛选列表（ID、时间、年级章节知识点、题型、A/B 卷）
│   │   ├── exam/                     # 组卷表单（exam-create-form）与抽题规则抽屉（blueprint-rule-drawer）
│   │   └── settings/                 # 设置弹窗（通用、AI 提供商、提示词、标准库重置、关于）
│   └── lib/
│       ├── agent-prompt-template.ts  # 通用 Agent 结构化题包出题提示词模板
│       ├── question-package-parser.ts# 外部大模型单题/多题 JSON 解析与题型推断纠偏
│       ├── exam.ts & exam-print.ts   # 纯本地原题抽题、蓝图配额校验与打印 HTML 生成
│       ├── tag-data/math.ts          # 初中数学（七至九年级）标准知识点树数据
│       └── ai/                       # 多提供商 AI 适配层
├── packaging/
│   ├── desktop/                      # Windows 桌面端 Electron 壳与打包配置
│   └── runtime/launcher.js           # 通用启动器（初始化数据目录、增量迁移、启动 standalone 服务）
├── prisma/                           # schema.prisma 与 SQLite 迁移文件
└── scripts/                          # 构建、打包、校验与种子脚本
```

---

## 核心特性（与 Release v1.0.0 对齐）

1. **开箱即用免登录**：Windows 桌面版以 `SINGLE_USER_MODE=true` 启动本地服务端，自动签发默认管理员会话并隐藏登录/退出界面，数据持久化在本地应用数据目录。
2. **免 API 外部题包批量录入**：首页默认选中「手动输入」，用户可一键复制「通用 Agent 提示词」连同题目图片发给外部大模型网页端，将生成的单题/多题 JSON 粘贴回来即可预览编辑、勾选反选并零 API 入库。
3. **纯本地原题组卷**：在「试卷」页支持简易抽题或通过「抽题规则蓝图」按题型（选择题、填空题、解答题）与知识点配额抽题，实时展示库存并毫秒级离线组卷，支持打印预览与 HTML/PDF 导出。
4. **初中数学知识树与平铺检索**：题库取消传统多层学科“错题本”隔离，统一平铺展示题目卡片，支持按 6 位短 ID、关键词、年级学期/章节/知识点、题型和 A/B 卷等级检索。
