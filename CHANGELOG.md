# 更新日志

本文件记录各正式版的改动，由 `scripts/changelog.sh` 根据提交信息生成，请勿手动编辑。
预览版的改动见 [GitHub Releases](https://github.com/Magic-Turtlecn/Mathlib/releases)，并归入其后的正式版。

## [2.0.1](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v2.0.1) - 2026-12-23

### ✨ 新功能
- GeoGebra 编辑器常驻载入 GG 命令按钮并提示历史配图命令引导

### 🛠 修复
- 更新 package-lock.json 修复全部依赖安全告警
- 升级 Electron 至 42.11.16 并更新桌面端描述

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v2.0.0...v2.0.1

## [2.0.0](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v2.0.0) - 2026-12-23

### ✨ 新功能
- 转型为纯本地单用户数学题库并接入离线 GeoGebra 与 KaTeX
- 完善平面图编辑器多选、吸附开关、样式调节、拖拽调长与坐标系联动
- 修正坐标轴刻度线方向并支持配图整体缩放、线宽与点大小
- 公式编辑器支持包裹选中数字与表达式

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v1.2.2...v2.0.0

## [1.2.2](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v1.2.2) - 2026-12-12

### ✨ 新功能
- 支持在设置中切换 GitHub 与 WebDAV 桌面端更新源

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v1.2.1...v1.2.2

## [1.2.1](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v1.2.1) - 2026-12-12

### ✨ 新功能
- 升级 2D 图编辑器支持抛物线拟合、解析式绘图与坐标系交互优化

### 🛠 修复
- 修复题目详情页矢量配图兼容性并默认展示原题图片
- 补充 figure-spec 测试文件的 FigureSpec 类型导入

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v1.2.0...v1.2.1

## [1.2.0](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v1.2.0) - 2026-12-11

### ✨ 新功能
- 升级 2D 平面图编辑器支持坐标系、曲线与智能几何吸附
- 题包预览弹窗支持直接保存并一键录入题库
- 优化知识点标准标签匹配、搜索排序与自定义标签章节挂载
- 桌面端右键菜单支持编辑区剪切复制粘贴与文本复制

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v1.1.0...v1.2.0

## [1.1.0](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v1.1.0) - 2026-12-02

### ✨ 新功能
- 新增 2D 平面图结构解析、曲线/长度/角度可视化编辑与标准 SVG 序列化
- 新增数学公式编辑器与 SVG 数学符号转换工具

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v1.0.3...v1.1.0

## [1.0.3](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v1.0.3) - 2026-12-01

### ✨ 新功能
- 美化桌面端更新提示弹窗并支持安装后自动删除安装包

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v1.0.2...v1.0.3

## [1.0.2](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v1.0.2) - 2026-12-01

### ✨ 新功能
- 题目录入支持附加自定义标签并同步至标签库
- 提示词引入北师大版初中数学教材目录与标准知识点约束
- 桌面端支持跨版本自动更新、下载进度展示与自动安装重启

### 🛠 修复
- 限制多用户模式免密登录并加固生产密钥校验

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v1.0.1...v1.0.2

## [1.0.1](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v1.0.1) - 2026-11-27

### ✨ 新功能
- 题库详情、预览弹窗与校对页支持单独移除 SVG 配图
- 软件版本更新后首次进入自动弹出一次更新日志
- 试卷打印新增 Word (.docx) 格式导出
- 题目详情页支持移除已上传的原题图片

### 🛠 修复
- 修复图片移除接口鉴权返回类型导致的构建报错
- 优化桌面端启动迁移检查并防止后退返回启动页

**完整变更**：https://github.com/Magic-Turtlecn/Mathlib/compare/v1.0...v1.0.1

## [1.0](https://github.com/Magic-Turtlecn/Mathlib/releases/tag/v1.0) - 2026-11-24

- 首个正式版本，此前的改动见 Git 提交历史

