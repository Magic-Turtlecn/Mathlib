# 快速开始

## 方式一：Windows 桌面版（推荐，开箱即用）

个人和家庭使用无需安装 Node.js、Docker 或配置任何服务器，直接前往 [Releases](https://github.com/Magic-Turtlecn/Mathlib/releases) 下载：

- **安装版**：`Mathlib-Win-Setup-<版本>-x64.exe`（支持启动自动检测更新）
- **便携版**：`Mathlib-Win-Portable-<版本>-x64.exe`（解压或单文件直接运行）

安装并打开后，系统自动以纯本地单用户免登录模式启动（监听 `127.0.0.1:39300`），直接进入首页 **「录入」** 界面；数据默认保存在 `%APPDATA%\Mathlib\data`。

## 方式二：本地源码运行

环境要求：Node.js 22+、npm、Git。

```bash
git clone https://github.com/Magic-Turtlecn/Mathlib.git
cd Mathlib
npm ci --registry=https://registry.npmjs.org
cp .env.example .env
npx prisma generate
npx prisma migrate dev
npx prisma db seed
npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/rebuild-system-tags.ts
npm run dev
```

访问 <http://localhost:3000> 即可使用。桌面端默认启用 `SINGLE_USER_MODE=true` 与 `NEXT_PUBLIC_SINGLE_USER=true`，本地调试时也可在 `.env` 中设置这两个变量以体验一致的免登录行为。

## 录入第一道题目（免 API 方式）

1. 打开 Mathlib 首页，确认停留在默认的 **「手动输入」** 页签。
2. 点击右上角 **「复制通用 Agent 提示词」**。
3. 打开常用大模型网页端（如 DeepSeek），粘贴提示词并上传题目图片发送。
4. 复制返回的 JSON 结果粘回 Mathlib 输入框，看到绿色识别面板后点击 **「直接一键录入题库（免 API）」**（多题为 **「一键全部录入题库」**）。

![首页录入入口](https://raw.githubusercontent.com/Magic-Turtlecn/Mathlib/main/doc/screenshots/upload.png)
