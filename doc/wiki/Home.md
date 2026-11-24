# Mathlib Wiki

**Mathlib** 是纯本地、免登录的初中数学题库与组卷系统（基于 `wrong-notebook` 转型演进为题库模式，已移除错题本与登录拦截）。支持外部 AI 题包免 API 一键导入、拍照/文字录入、SVG 矢量配图与图形选项展示、初中数学知识树平铺检索，以及纯本地原题按规则组卷打印。

![题库卡片与筛选入口](https://raw.githubusercontent.com/Magic-Turtlecn/Mathlib/main/doc/screenshots/notebook.png)

## 页面导航

| 你想做什么 | 对应页面 |
| --- | --- |
| 下载 Windows 桌面端或本地源码启动 | [快速开始](Quick-Start) |
| 用 Docker 部署或配置 HTTPS | [部署与升级](Deployment) |
| 在设置中配置内置 AI 模型（可选） | [AI 模型配置](AI-Configuration) |
| 使用手动输入题包、拍照、筛选与打印 | [题库使用指南](User-Guide) |
| 按题型与知识点蓝图本地原题组卷 | [组卷与打印](Practice-and-Exams) |
| 了解单用户免登录、设置项与标准库重置 | [设置与运行说明](Settings-and-Users) |
| 备份桌面版数据目录或 Docker 数据卷 | [数据备份与恢复](Backup-and-Restore) |
| 了解代码结构、测试与桌面打包 | [开发与贡献](Development) |
| 排查安装、提示词导入、公式或打印问题 | [常见问题](FAQ) |

## 核心流程

1. 下载运行 Windows 桌面版 `Mathlib-Win-Setup-<版本>-x64.exe`（或便携版），免登录直接进入首页 **「录入」**。
2. 在默认 **「手动输入」** 中点击 **「复制通用 Agent 提示词」**，连同题目图片发给外部大模型（如 DeepSeek 网页端），再把返回的 JSON 题包粘回即可免 API 一键入库。
3. 在 **「题库」** 和 **「知识点」** 页按年级学期、章节、知识点、题型（选择/填空/解答）和 A/B 卷筛选检索题目。
4. 在 **「试卷」** 页按题型配额与必选知识点抽题，零 API 本地生成原题试卷并打印或保存 PDF。

## 项目入口

[源码](https://github.com/Magic-Turtlecn/Mathlib) · [版本发布](https://github.com/Magic-Turtlecn/Mathlib/releases) · [问题反馈](https://github.com/Magic-Turtlecn/Mathlib/issues)
