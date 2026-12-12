# 版本发布指南

本文档说明 Mathlib 如何从公开 `main` 分支创建版本标签并触发 GitHub Releases 自动构建（含 Windows 桌面端安装包）。

## 版本标签策略

项目采用语义化版本（如 `v1.0`、`v1.0.1`），预发布版本可附加后缀（如 `v1.0.1-1`）：

| 类型 | 格式示例 | 说明 |
| --- | --- | --- |
| 正式版 | `v1.0`、`v1.1.0` | **须经维护者确认后才能创建与推送**，AI 代理不得自行打正式版标签 |
| 预发布版 | `v1.0.1-1` | 带 `-` 后缀的标签将被 `.github/workflows/release.yml` 标记为 Pre-release |

推送 `v*` 标签后，GitHub Actions 会并行触发两项工作流：
1. `.github/workflows/release.yml`：调用 `scripts/release-notes.sh` 生成更新日志并创建 GitHub Release。
2. `.github/workflows/packages.yml`：在 `windows-latest` 构建 `dist/bundle` 与 Windows x64 桌面安装版（`Mathlib-Win-Setup-<版本>-x64.exe`、`latest.yml`、`*.blockmap`）及 `SHA256SUMS.txt`，自动上传至对应 Release；若为正式版标签且仓库配置了 WebDAV Secrets，还会自动将安装版与 `latest.yml` 同步至 WebDAV 并清理旧版本安装包。

> 版本号由构建工作流自动从标签（去掉前缀 `v`）提取并传入 `PACKAGE_VERSION`，用于桌面端 `electron-builder` 产物命名与 `electron-updater` 更新检查。

## 可选：正式版自动同步到坚果云 WebDAV

如需在每次发布**正式版**（标签不含 `-` 后缀）时自动同步更新包到国内坚果云 WebDAV 目录，可在 GitHub 仓库 `Settings → Secrets and variables → Actions` 配置以下 Repository Secrets（未配置时自动跳过）：

| Secret 名称 | 说明 | 示例 |
| --- | --- | --- |
| `WEBDAV_URL` | 坚果云 WebDAV 目标目录地址 | `https://dav.jianguoyun.com/dav/MathlibUpdate/` |
| `WEBDAV_USERNAME` | 坚果云登录邮箱 | `example@jianguoyun.com` |
| `WEBDAV_PASSWORD` | 坚果云「第三方应用管理」生成的专用应用密码 | — |

工作流由 `scripts/package/sync-webdav.mjs` 执行：**先上传新版 `Mathlib-Win-Setup-<版本>-x64.exe`，再上传 `latest.yml`，最后自动删除目录中旧版本安装包（仅保留最新版）**，不上传 `*.blockmap` 与 `SHA256SUMS.txt` 以节省免费版月度上传流量。

## 发布操作流程

### 1. 确保代码与文档已提交

```bash
git status
git add .
git commit -m "docs: 同步发布说明与文档"
git push origin main
```

### 2. 正式版：更新 CHANGELOG.md

正式版发布前，使用 `scripts/changelog.sh` 生成 [CHANGELOG.md](../CHANGELOG.md) 并提交：

```bash
bash scripts/changelog.sh v1.0.1
git add CHANGELOG.md
git commit -m "docs: 更新 CHANGELOG，发布 v1.0.1"
git push origin main
```

### 3. 创建并推送版本标签

```bash
# 正式版标签须经维护者确认后再创建
git tag v1.0.1
git push origin v1.0.1
```

### 4. 查看构建与发布产物

访问 GitHub 仓库 `Magic-Turtlecn/Mathlib` 的 **Actions** 与 **Releases** 页面确认安装包上传完成。
