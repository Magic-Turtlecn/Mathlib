<p align="center">
  <img src="public/icons/icon.png" width="128" height="128" alt="Mathlib应用图标">
</p>

# Mathlib - AI 初中数学题库、搜题与智能错题管理系统

> 专注于初中数学（北师大版七至九年级全套体系），集拍照搜题、智能解析、错题收录、变式训练、SVG 动态讲解与组卷打印于一体的现代化数学学习平台。

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![GitHub Release](https://img.shields.io/github/v/release/Magic-Turtlecn/Mathlib?include_prereleases)](https://github.com/Magic-Turtlecn/Mathlib/releases)
[![Build Status](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/packages.yml/badge.svg)](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/packages.yml)
[![CI](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/ci.yml/badge.svg)](https://github.com/Magic-Turtlecn/Mathlib/actions/workflows/ci.yml)
[![GitHub Repo stars](https://img.shields.io/github/stars/Magic-Turtlecn/Mathlib?style=social)](https://github.com/Magic-Turtlecn/Mathlib)

Mathlib 是一个基于多模态大语言模型（LLM）的智能数学学习助手。无论是学生自学整理、家长辅导还是教师备课，只需拍照或粘贴题目，AI 即可自动识别题目、提取公式、分步解答、诊断错因，并自动归类到对应的知识点。

---

### 💻 桌面端开箱即用（推荐）

针对个人学习与日常使用，Mathlib 提供 **Windows 桌面端应用（EXE）**：
- **免除配置**：内置独立的本地服务与轻量数据库，无需安装 Docker 或 Node.js 环境。
- **开箱即用免登录**：安装打开直接进入主系统，无需注册或输入账号密码。
- **自动检查更新（Auto-Update）**：每次启动自动检测最新版本，支持一键平滑增量更新；也可随时按 `Alt` 键在菜单栏「帮助」→「检查更新...」手动检测。
- **数据完全本地化**：所有题库与笔记数据安全保存在本机，卸载或更新不会丢失。

📥 **下载安装**：前往 [GitHub Releases](https://github.com/Magic-Turtlecn/Mathlib/releases) 下载最新版安装包：
- **安装版**：`Mathlib-Win-Setup-<版本>-x64.exe`（推荐，支持后续自动静默检测与升级覆盖）
- **免安装便携版**：`Mathlib-Win-Portable-<版本>-x64.exe`（绿色单文件，解压即用）

---

## 🖼️ 核心功能预览

以下截图展示系统的错题管理、动态讲解、题目解析与复习闭环。

**错题管理与筛选**：集中查看题目摘要、难度星级和知识点，支持按年级、学期、掌握程度及 A/B 卷快速筛选，支持通过 6 位题目 ID 精确定位或批量打印。

![错题本卡片与筛选](doc/screenshots/notebook.png)

<details>
<summary><strong>📷 题目录入：拍照上传、剪贴板粘贴与智能判重</strong></summary>

支持拍照、本地图片上传、剪贴板截图粘贴（Ctrl/⌘+V）以及文本录入。支持导入前人工校对确认；导入时自动计算题干相似度，超过阈值自动关联而不重复添加。支持直接粘贴外部 AI Agent 结构化题包，提供高保真题库效果预览、多题内容编辑与自选勾选/反选批量录入。

![首页录入与快捷操作](doc/screenshots/upload.png)

</details>

<details>
<summary><strong>📝 题目详情与公式排版：LaTeX 渲染与 SVG 矢量配图重绘</strong></summary>

题目公式通过 KaTeX 呈现专业印刷级排版；AI 自动提取题目配图并用 SVG 矢量重绘，清晰无噪点；支持查看原题照片，提供一键“修复 LaTeX”与“重新生成解答”。

![题目详情与排版](doc/screenshots/question-detail.png)

</details>

<details>
<summary><strong>🎬 SVG 动画讲解：复杂解题思路分步动态推导</strong></summary>

针对几何证明、辅助线添加或代数规律题，AI 自动生成分步骤的 SVG 动画讲解，支持播放、暂停、进度拖拽与全屏演示。

![六边形题目的 SVG 动画讲解](doc/screenshots/svg-animation.png)

</details>

<details>
<summary><strong>🔄 举一反三与艾宾浩斯复习：掌握概率评估与智能组卷</strong></summary>

基于原题智能生成同考点变式题进行实战练习，AI 智能批改；根据作答历史动态评估题目掌握概率，按艾宾浩斯记忆曲线智能提示“今日待复习”题目；支持一键组卷与 A4 高清打印。

![举一反三作答历史与掌握度评估](doc/screenshots/mastery-history.png)

![试卷生成与打印预览](doc/screenshots/exam-print.png)

</details>

<details>
<summary><strong>📚 结构化知识树与学情统计</strong></summary>

内置七至九年级完整的层级知识点树，支持自定义扩展；学习统计看板清晰呈现做题总量、掌握率、学科分布与月度复习趋势。

![知识点体系浏览](doc/screenshots/knowledge-tags.png)

![学习数据看板](doc/screenshots/error-stats.png)

</details>

---

## ✨ 特性一览

### 1. 智能录入与识别
- **多途径输入**：支持图片拍照上传、剪贴板粘贴、矩形框选批量录题、纯文字/Markdown/LaTeX 录入。
- **免 API 外部 Agent 题包批量导入**：支持一键粘贴任意外部大模型（ChatGPT、Claude、DeepSeek、Kimi 等）生成的单题或多题 JSON 数据包，自动识别分类、难度、标签与配图；支持录入前**高保真题库效果预览与编辑**、**单题/批量勾选与反选**，零 API 消耗一键极速批量入库！
- **多模态大模型识别**：一键识别题干、标准答案、分步解析、错因分析，并自动从知识库匹配标签。
- **相似度智能判重**：内置文本相似度算法（默认阈值 90%，可自定义），重复出现的错题自动增加做错计数，避免题库冗余。
- **6 位短 ID 索引**：每道题目分配全局独立 6 位标识符，纸质试卷打印包含来源 ID，方便线下面批后一键回填。

### 2. 深度教学辅助
- **专业公式排版**：全面支持 KaTeX 数学公式渲染（`$…$`、`$$…$$`），公式语法异常时支持 AI 一键语法修正。
- **SVG 矢量配图**：AI 自动根据题目特征重绘清晰的 SVG 几何图形与函数图像，告别模糊手拍图。
- **分步动态动画**：基于 SMIL 的 SVG 交互式动画讲解，将抽象解题思路转为可视化动态过程。
- **GeoGebra 动态探究**：针对函数与几何题，支持生成可交互的 GeoGebra 动态图形。
- **难度星级评定**：参考竞赛与课标标准智能评定 1~5 星难度，4 星以上自动归入压轴提升。

### 3. 科学复习闭环
- **同知识点举一反三**：AI 针对薄弱点实时生成同类变式题，支持填空/解答，提交后自动对照判题。
- **掌握度评估算法**：根据练习历史数据动态计算掌握概率（待复习、复习中、已掌握）。
- **艾宾浩斯遗忘曲线**：按 1、2、4、7、15、30 天周期智能安排复习计划，首页呈现“今日待复习”。
- **试卷智能生成与打印**：按知识点、错题本自由抽题生成 A4 排版试卷，支持附带答案解析，可导出 HTML/PDF。

---

## 🚀 部署与使用方式

Mathlib 支持多样化的使用环境，根据您的场景选择最适合的方式：

### 方式一：Windows 桌面版（个人使用首选 ⭐⭐⭐⭐⭐）
1. 访问 [Releases 页面](https://github.com/Magic-Turtlecn/Mathlib/releases)。
2. 下载 `Mathlib-Win-Setup-<版本>-x64.exe` 双击安装。
3. 打开即用，无需登录。在「设置」中填入您的 AI API Key 即可畅享完整功能。
4. 支持开机或启动时自动检查更新，也可按 `Alt` 键在顶部菜单「帮助」→「检查更新...」手动检测。

### 方式二：Docker 容器部署（私有服务器 / NAS 推荐 ⭐⭐⭐⭐）
适合部署在群晖、威联通、飞牛OS、云服务器或局域网主机中供多设备共享访问。

```bash
# 1. 创建本地数据存储目录
mkdir -p mathlib/data mathlib/config
cd mathlib

# 2. 启动容器（支持 linux/amd64 与 linux/arm64）
docker run -d --name mathlib \
  --restart always \
  -p 3000:3000 \
  -e NEXTAUTH_SECRET="$(openssl rand -base64 32)" \
  -v "$(pwd)/data:/app/data" \
  -v "$(pwd)/config:/app/config" \
  ghcr.io/magic-turtlecn/mathlib:latest
```

或使用 Docker Compose 启动：
```yaml
services:
  mathlib:
    image: ghcr.io/magic-turtlecn/mathlib:latest
    container_name: mathlib
    restart: always
    ports:
      - "3000:3000"
    environment:
      - NEXTAUTH_SECRET=your_random_secret_here
    volumes:
      - ./data:/app/data
      - ./config:/app/config
```

### 方式三：npm 全局安装
适合已有 Node.js 22+ 环境的服务器或终端用户：
```bash
npm install -g wrong-notebook
wrong-notebook --port 3000
```

### 方式四：本地源码开发调试
```bash
# 1. 克隆代码仓库
git clone https://github.com/Magic-Turtlecn/Mathlib.git
cd Mathlib

# 2. 安装项目依赖
npm ci

# 3. 准备环境变量与数据库
cp .env.example .env
npx prisma migrate dev
npx prisma db seed
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/rebuild-system-tags.ts

# 4. 启动开发服务器
npm run dev
```

---

## ⚙️ AI 模型接入与配置

可在网页界面的「设置」中直接配置与测试，即时生效（无需重启服务器）。

| 提供商 | 推荐模型 | 认证与配置说明 |
|:---|:---|:---|
| **MiniMax** | `MiniMax-M3.1-Flash` | 官方多模态通道，填入 API Key 即可开箱即用 |
| **智谱 GLM** | `glm-5.3-flash` | 填入智谱 API Key，地址留空默认中国大陆官方源 |
| **DeepSeek** | `deepseek-flash` | 填入 DeepSeek API Key，适合高质量逻辑推理 |
| **Kimi (月之暗面)** | `kimi-k3` | 填入 Moonshot API Key，支持长上下文题目处理 |
| **Google Gemini** | `gemini-3.8-flash` | 推荐，多模态识别与 SVG 绘图能力极其优秀 |
| **Anthropic Claude** | `claude-sonnet-5-5` | 逻辑严密，代码与 SVG 生成极佳 |
| **OpenAI / 兼容接口** | `gpt-6.1-sol` / 各类兼容模型 | 支持自定义 Base URL（如硅基流动、通义千问等第三方服务） |
| **Azure OpenAI** | 部署自定义模型 | 填入 Endpoint 与 Deployment Name |

> **提示**：为获得最佳体验，请确保选择的模型支持图片输入（多模态视觉能力）并具备良好的 SVG 输出规范。

---

## 🛠️ 技术架构

- **前端框架**：[Next.js 16](https://nextjs.org/) (App Router) + [React 19](https://react.dev/) + TypeScript
- **桌面端技术**：[Electron](https://www.electronjs.org/) + `electron-builder` + `electron-updater`（支持增量更新）
- **数据持久化**：[SQLite](https://www.sqlite.org/) + [Prisma 5](https://www.prisma.io/)（自动迁移）
- **UI 与排版**：Tailwind CSS v4 + Radix UI + KaTeX 公式引擎
- **自动化测试**：Vitest（单元测试与集成测试）+ Playwright（端到端测试）

---

## 📚 项目文档导航

- [安装包与全平台构建指南 (INSTALL_PACKAGES.md)](doc/INSTALL_PACKAGES.md)
- [版本发布与标签策略 (release-guide.md)](doc/release-guide.md)
- [HTTPS 配置指南 (HTTPS_SETUP.md)](doc/HTTPS_SETUP.md)
- [应用时区说明 (TIME_ZONE.md)](doc/TIME_ZONE.md)
- [开发规范与架构约定 (AGENTS.md)](AGENTS.md)

---

## 🤝 贡献与许可

- 本项目采用 [MIT License](LICENSE) 开源协议。
- 欢迎提交 Issue 与 Pull Request 共同改进初中数学 AI 学习体验。
