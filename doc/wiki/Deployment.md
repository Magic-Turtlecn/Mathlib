# 部署与升级

个人电脑日常使用推荐直接下载 [Windows 桌面版](Quick-Start)。如需在局域网主机或 NAS 上运行，可使用 Docker Compose 部署。

## Docker Compose 部署（单用户免登录模式）

```bash
mkdir -p mathlib/data mathlib/config
cd mathlib
```

新建 `docker-compose.yml`：

```yaml
services:
  mathlib:
    image: ghcr.io/magic-turtlecn/mathlib:latest
    container_name: mathlib
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      SINGLE_USER_MODE: "true"
      NEXT_PUBLIC_SINGLE_USER: "true"
      NEXTAUTH_SECRET: ${NEXTAUTH_SECRET:-replace-with-random-secret}
      NEXTAUTH_URL: ${NEXTAUTH_URL:-http://localhost:3000}
      PRESERVE_EXISTING_DATA: "true"
    volumes:
      - ./data:/app/data
      - ./config:/app/config
```

启动并检查健康接口：

```bash
docker compose up -d
curl --fail http://localhost:3000/api/health
```

## 持久化目录

| 容器目录 | 内容 |
| --- | --- |
| `/app/data` | SQLite 数据库及初始化标记 |
| `/app/config` | 网页保存的 AI 配置、提示词与全局设置 |
| `/app/certs` | 启用内置 HTTPS 时的证书（详见 [HTTPS 配置文档](https://github.com/Magic-Turtlecn/Mathlib/blob/main/doc/HTTPS_SETUP.md)） |

## 桌面版升级

Windows 安装版（`Mathlib-Win-Setup-<版本>-x64.exe`）启动时会自动检测 GitHub Releases 新版本并提示覆盖安装；也可按 `Alt` 键点击「帮助 → 检查更新...」手动检测。数据保存在 `%APPDATA%\Mathlib\data`，升级不会删除已有题目和试卷。
