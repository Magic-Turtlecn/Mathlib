<p align="center">
  <img src="public/icons/icon.png" width="128" height="128" alt="Mathlib应用图标">
</p>

# Mathlib - 初中数学题库与组卷系统

> 专注于初中数学（七至九年级知识点体系），集免 API 外部 AI 题包极速导入、拍照/文字录入、SVG 矢量配图与图形选项展示、题库检索以及纯本地原题按规则组卷打印于一体的桌面/Web 题库工具。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![GitHub Release](https://img.shields.io/github/v/release/Magic-Turtlecn/Mathlib?include_prereleases)](https://github.com/Magic-Turtlecn/Mathlib/releases)
[![Build Status](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/packages.yml/badge.svg)](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/packages.yml)
[![GitHub Repo stars](https://img.shields.io/github/stars/Magic-Turtlecn/Mathlib?style=social)](https://github.com/Magic-Turtlecn/Mathlib)

Mathlib 旨在帮助学生、家长与老师零门槛搭建本地个人初中数学题库。您可以直接复制内置的「通用 Agent 提示词」配合任意外部大模型网页端（如 DeepSeek、ChatGPT、Claude、Kimi 等）看图整理题目，再一键粘贴入库，**无需配置 API Key 即可使用完整录题与组卷流程**；也可在设置中填入 API Key 使用内置拍照识题与智能解题能力。

---

### 💻 桌面端开箱即用（推荐）

针对个人学习与家庭日常使用，Mathlib 提供 **Windows 桌面端应用（EXE）**：
- **纯本地免登录**：内置单用户模式（`SINGLE_USER_MODE=true`），安装打开直达「录入」首页，无需注册、无需记账号密码。
- **零环境依赖**：内置独立 Node.js 服务端与 SQLite 轻量数据库，无需安装 Docker 或 Node.js。
- **自动检查更新（Auto-Update）**：Windows 安装版每次启动自动检测最新版本并支持跨版本直接升级；下载过程中显示进度与下载目录，下载完成后告知安装包保存路径并自动完成安装与重启；也可随时按 `Alt` 键在顶部菜单「帮助」→「检查更新...」手动检测。
- **数据完全本地化**：所有题库、配图与试卷数据安全保存在本机系统应用数据目录（`%APPDATA%\Mathlib\data`），卸载或更新不会丢失。

📥 **下载安装**：前往 [GitHub Releases](https://github.com/Magic-Turtlecn/Mathlib/releases) 下载最新版 Windows 安装包：
- **安装版**：`Mathlib-Win-Setup-<版本>-x64.exe`（推荐，支持后续自动检测更新与升级覆盖）
- **免安装便携版**：`Mathlib-Win-Portable-<版本>-x64.exe`（绿色单文件，解压即用）

---

## 🖼️ 核心功能预览

系统顶部导航聚焦四大核心入口：**录入** · **题库** · **知识点** · **试卷**。

**题库管理与多维筛选**：平铺展示全部数学题目卡片（含 6 位短 ID、题型徽章、难度星级与知识点标签），支持按关键词/6 位 ID、录入时间、年级学期→章节→知识点、题型（选择/填空/解答）以及 A/B 卷等级筛选，支持导出打印与题目相似度比对。

![题库卡片与筛选](doc/screenshots/notebook.png)

<details>
<summary><strong>✍️ 题目录入：默认「手动输入」免 API 批量入库 / 拍照识别 / 直接录入</strong></summary>

首页默认停留在「手动输入」页签，支持一键复制「通用 Agent 提示词」发送给外部大模型网页端，将返回的单题或多题 JSON 数据包粘贴回来即可自动识别并展示**绿色免 API 解析面板**——支持题库效果预览、逐题编辑、全选/反选一键批量入库；同时保留拍照上传（支持裁剪与多题框选批量导入）及纯手工直接录入入口。

![首页录入与快捷操作](doc/screenshots/upload.png)

</details>

<details>
<summary><strong>📝 题目详情与公式排版：KaTeX 公式、SVG 矢量配图与图形选项</strong></summary>

题目、答案与解析采用 KaTeX 呈现印刷级数学公式排版，支持题目配图 SVG 矢量渲染与选择题图形选项展示；详情页支持在线编辑、查看/替换/移除原题图片、一键「修复 LaTeX」、AI 重新生成解答或重绘配图。

![题目详情与排版](doc/screenshots/question-detail.png)

</details>

<details>
<summary><strong>📄 纯本地原题组卷与 A4 打印（零 API 消耗）</strong></summary>

在「试卷」页新建试卷时，既可按知识点和数量快速出卷，也可打开**「配置抽题规则（题型/必选知识点）」**抽屉，查看题库实时库存并精确设定选择题、填空题、解答题数量及必考知识点；毫秒级本地原题组卷，生成后可直接进入打印预览（可选是否包含答案页）、保存 PDF、下载 Word（`.docx`，含原生可编辑公式与配图）或下载 HTML；此外也支持在「题库」页筛选后直接「导出打印」。

![试卷打印预览](doc/screenshots/exam-print.png)

</details>

<details>
<summary><strong>📚 初中数学知识树浏览与题数统计</strong></summary>

内置初中数学（七至九年级）层级知识点体系与自定义标签扩展，支持模糊搜索知识点并点击直达关联题目列表。

![知识点体系浏览](doc/screenshots/knowledge-tags.png)

</details>

---

## ✨ 特性一览

### 1. 智能与免 API 题目录入
- **默认「手动输入」题包极速导入**：一键复制严格遵循北师大版初中数学教材目录划分的「通用 Agent 提示词」发给任意外部大模型（DeepSeek、ChatGPT、Claude、Kimi、豆包等），支持单题对象与多题 JSON 数组批量解析，支持 2D 平面图结构化描述 `figureSpec`（点、实/虚线段、圆/圆弧、文本标注，可在前端可视化拖拽微调后自动序列化为标准 SVG）、题目配图 `figureSvg` 与选择题图形选项 `options`；粘贴后支持**高保真题库效果预览与编辑**、**全选/反选**以及**录入时附加自定义标签**，零 API 消耗一键入库。
- **多途径补充录入**：支持图片上传/拖拽、剪贴板粘贴（`Ctrl/⌘+V`）、屏幕截图、多题框选批量导入以及表单直接录入，所有录入方式均支持同步附加自定义标签。
- **题目相似度判重**：导入时自动与题库现有题干比对相似度（默认阈值 90%，可在设置中调整为 1%～100%），避免重复录入。
- **6 位短 ID 索引**：每道题目分配独立 6 位标识符，支持按 ID 快速定位，打印试卷时同步保留来源 ID。
- **更新提示与记录**：版本升级后首次打开软件会自动弹出一次该版本的新增功能与修复列表，日常可在「设置 → 关于 → 更新日志」随时查看。

### 2. 公式与图形排版
- **KaTeX 数学公式渲染**：全面支持行内公式（`$...$`）与独立公式（`$$...$$`），遇到公式语法异常时可点击「修复 LaTeX」。
- **SVG 矢量配图与选项**：支持清晰无损的 SVG 几何图形、函数图像与三视图选项渲染，彻底告别模糊拍照裁剪图。
- **难度星级与 A/B 卷归类**：支持 1～5 星难度评级，区分选择题、填空题、解答题及 A 卷/B 卷/其他定位。

### 3. 纯本地组卷与打印导出
- **双向细目抽题规则**：支持按选择题、填空题、解答题分别设置题量，并指定必须包含的知识点与对应题量，实时校验题库库存。
- **零 API 毫秒级原题组卷**：直接从题库抽取原题生成排版工整的 A4 试卷，不消耗任何外部 AI 额度。
- **灵活打印与导出**：试卷支持勾选「包含答案页」、直接打印/保存为 PDF、下载排版整洁且公式可编辑的 Word（`.docx`）文件或独立 HTML 文件；「题库」页亦支持筛选后批量勾选导出打印。

---

## 🚀 安装与运行方式

### 方式一：Windows 桌面版（个人与家庭使用首选）
1. 前往 [GitHub Releases](https://github.com/Magic-Turtlecn/Mathlib/releases) 下载 `Mathlib-Win-Setup-<版本>-x64.exe` 或免安装便携版 `Mathlib-Win-Portable-<版本>-x64.exe`。
2. 双击安装并打开即可直接进入首页使用，**无需登录**，数据全部保存在本地。
3. 若只使用「手动输入 + 通用提示词」方案，**无需配置任何 API Key**；如需使用软件内置拍照识题或重新解题功能，可在右上角「设置 → AI 提供商」中填入 API Key。

### 方式二：Docker 部署（私有主机 / NAS）
适合部署在局域网主机或 NAS 上供多终端访问：
```bash
mkdir -p mathlib/data mathlib/config
cd mathlib

docker run -d --name mathlib \
  --restart always \
  -p 3000:3000 \
  -e SINGLE_USER_MODE=true \
  -e NEXT_PUBLIC_SINGLE_USER=true \
  -e NEXTAUTH_SECRET="$(openssl rand -base64 32)" \
  -v "$(pwd)/data:/app/data" \
  -v "$(pwd)/config:/app/config" \
  ghcr.io/magic-turtlecn/mathlib:latest
```

### 方式三：本地源码运行
需要 Node.js 22+：
```bash
git clone https://github.com/Magic-Turtlecn/Mathlib.git
cd Mathlib

npm ci --registry=https://registry.npmjs.org
cp .env.example .env
npx prisma migrate dev
npx prisma db seed
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/rebuild-system-tags.ts

npm run dev
```

---

## ⚙️ 内置 AI 模型支持（可选）

使用「手动输入 + 外部大模型网页端」模式时可不配置；若需启用内置识题/解题功能，可在「设置 → AI 提供商」中配置并测试：

| 提供商 | 默认/推荐模型 | 说明 |
|:---|:---|:---|
| **MiniMax** | `MiniMax-M3.1-Flash` | 官方 OpenAI 兼容通道，填入 API Key 即可 |
| **智谱 GLM** | `glm-5.3-flash` | 填入智谱 API Key，地址留空默认中国大陆官方源 |
| **DeepSeek** | `deepseek-flash` | 填入 DeepSeek API Key |
| **Kimi** | `kimi-k3` | 填入 Moonshot API Key |
| **Google Gemini** | `gemini-*` | 支持多模态识别与 SVG 绘图 |
| **Anthropic Claude** | `claude-*` | 支持 Anthropic 及兼容接口 |
| **OpenAI / 兼容接口** | 自定义模型 | 支持多个配置实例与自定义 Base URL |
| **Azure OpenAI** | 自定义部署名 | 填入 Endpoint 与 Deployment Name |

---

## 🛠️ 技术架构

- **前端框架**：[Next.js 16](https://nextjs.org/) (App Router) + [React 19](https://react.dev/) + TypeScript
- **桌面端**：[Electron](https://www.electronjs.org/) + `electron-builder` + `electron-updater`
- **数据存储**：[SQLite](https://www.sqlite.org/) + [Prisma 5](https://www.prisma.io/)（自动增量迁移）
- **界面与公式**：Tailwind CSS 4 + Radix UI + KaTeX
- **自动化测试**：Vitest（单元测试与集成测试）+ Playwright（E2E 测试）

---

## 📚 项目文档

- [项目概览 (PROJECT_OVERVIEW.md)](doc/PROJECT_OVERVIEW.md)
- [核心业务流与操作说明 (operational_flow.md)](doc/operational_flow.md)
- [安装包构建与桌面端说明 (INSTALL_PACKAGES.md)](doc/INSTALL_PACKAGES.md)
- [版本发布指南 (release-guide.md)](doc/release-guide.md)
- [Markdown 与公式指南 (MARKDOWN_GUIDE.md)](doc/MARKDOWN_GUIDE.md)
- [开发规范与代理约定 (AGENTS.md)](AGENTS.md)

---

## 🤝 许可

本项目基于 [wrong-notebook](https://github.com/wttwins/wrong-notebook) 演进重构，采用 [MIT License](LICENSE) 开源协议。
