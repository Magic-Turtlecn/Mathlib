# 开发与贡献

开发环境初始化见[快速开始](Quick-Start)。提交改动前，请先阅读仓库根目录的 [AGENTS.md](https://github.com/Magic-Turtlecn/Mathlib/blob/main/AGENTS.md)。

## 技术栈与代码入口

项目采用 Next.js 16 App Router、React 19、TypeScript、Tailwind CSS 4、Radix UI、Prisma 5、SQLite 与 Electron；公式通过 KaTeX 渲染。

| 目录或文件 | 职责 |
| --- | --- |
| `src/app/` | 页面与 API 路由 |
| `src/components/` | 业务组件（`package-import/`、`exam/`、`error-list.tsx`、`error-detail/`、`settings/`）与基础 UI |
| `src/lib/agent-prompt-template.ts` | 通用 Agent 结构化题包提示词模板 |
| `src/lib/question-package-parser.ts` | 外部题包解析与题型纠偏 |
| `src/lib/exam.ts`、`src/lib/exam-print.ts` | 纯本地原题抽题逻辑与打印 HTML 生成 |
| `src/lib/ai/` | 多提供商 AI 封装与提示词 |
| `src/lib/tag-data/math.ts` | 初中数学（七至九年级）标准知识点树 |
| `prisma/` | 数据模型、迁移与预置种子 |
| `packaging/desktop/`、`scripts/package/` | Windows Electron 桌面壳与安装包构建脚本 |

## 常用检查与构建命令

```bash
npm run lint
npm run test:unit
npm run test:integration
npm run test:e2e
bash scripts/ci.sh
```

桌面安装包本地构建见 [安装包与桌面端说明](https://github.com/Magic-Turtlecn/Mathlib/blob/main/doc/INSTALL_PACKAGES.md)，版本标签与发布流程见 [版本发布指南](https://github.com/Magic-Turtlecn/Mathlib/blob/main/doc/release-guide.md)。
