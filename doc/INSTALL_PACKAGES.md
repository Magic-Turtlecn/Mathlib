# 安装包与桌面端说明

Mathlib 当前版本以 **Windows 桌面安装包**为主要发布产物（由 `.github/workflows/packages.yml` 自动构建并上传至 [GitHub Releases](https://github.com/Magic-Turtlecn/Mathlib/releases)）。

| 平台 | 文件 | 说明 |
| --- | --- | --- |
| Windows（主发布） | `Mathlib-Win-Setup-<版本>-x64.exe` | NSIS 安装版，支持自动检查更新与覆盖升级 |

校验和见 Release 中的 `SHA256SUMS.txt`。

桌面端运行同一份 Next.js standalone 服务端与通用启动器 `packaging/runtime/launcher.js`：

- **纯本地免登录**：桌面壳 `packaging/desktop/main.js` 启动服务端时注入 `SINGLE_USER_MODE=true` 与 `NEXT_PUBLIC_SINGLE_USER=true`，无需登录即可直接进入系统。
- **首次启动与增量迁移**：首次启动复制预置数据库（含默认管理员记录与初中数学标准知识点标签库）；后续每次启动执行 `prisma migrate deploy`，只做增量迁移，保留已有数据。
- **数据隔离**：数据库、`config/app-config.json` 和会话密钥均保存在系统应用数据目录，安装目录可保持只读，卸载或更新不会删除数据。

## Windows 桌面版详情

桌面版基于 Electron（`packaging/desktop/`），内置独立服务端，打开即用：

- **监听地址与端口**：只监听 `127.0.0.1`，默认端口 `39300`，被占用时自动顺延。
- **数据目录**：`%APPDATA%\Mathlib\data`；服务端运行日志位于 `%APPDATA%\Mathlib\data\logs\server.log`，更新日志位于 `%APPDATA%\Mathlib\data\logs\updater.log`。
- **自动更新**：安装版（NSIS）已集成 `electron-updater`，每次启动自动检测新版本（支持跨版本直接升级，禁用差分补丁校验以提升跨版本成功率）；也可按 `Alt` 键唤出菜单栏选择「帮助 → 检查更新...」或在「设置 → 通用 / 关于」手动触发检测。发现新版本时通过统一更新弹窗清晰展示更新说明与更新包下载目录（支持复制路径或打开文件夹）；下载完成后会告知安装包保存路径并在倒计时 5 秒后自动退出、静默安装并重启，新版启动时自动删除已安装的更新包缓存。软件升级后首次进入主界面会自动弹出一次该版本的更新内容说明（后续可在「设置 → 关于 → 更新日志」随时重看）。
- **更新源切换（GitHub / WebDAV）**：可在「设置 → 通用 → 桌面端更新源」选择走 **GitHub 官方源（海外）** 或 **WebDAV 自定义源（国内，如坚果云）**，支持填写 WebDAV 目录地址、账号与第三方应用授权密码并在线测试连通性。若选择 WebDAV，需将发布产物中的 `latest.yml` 与 `Mathlib-Win-Setup-<版本>-x64.exe` 上传至对应的 WebDAV 目录（也可在 GitHub Secrets 中配置 `WEBDAV_URL`、`WEBDAV_USERNAME`、`WEBDAV_PASSWORD`，由发布工作流在正式版发版时自动同步并清理旧包，详见 [release-guide.md](release-guide.md)）。
- **未签名提示**：安装包未进行商业代码签名，Windows 首次运行若弹出 SmartScreen 提示，选择「更多信息 → 仍要运行」即可。

## 本地构建桌面安装包

需要 Node.js 22+，且 Windows 安装包需在 Windows 环境构建（因 Prisma 原生引擎需与目标系统匹配）：

```bash
npm ci --registry=https://registry.npmjs.org
node scripts/package/build.mjs bundle                 # 构建通用服务端包 dist/bundle
node scripts/package/build.mjs desktop --win --x64    # 输出到 dist/desktop/release/
```

构建完成后，安装包位于 `dist/desktop/release/` 目录（包含 `Mathlib-Win-Setup-<版本>-x64.exe`、`latest.yml`、`*.blockmap` 以及解包目录 `win-unpacked/`）。

> 注：仓库 `packaging/` 目录下还保留了来源于上游项目的 `npm/`、`fnos/`、`android/` 等多平台打包配置与脚本，当前 `.github/workflows/packages.yml` 仅启用了 Windows x64 桌面端构建与 Release 上传。
