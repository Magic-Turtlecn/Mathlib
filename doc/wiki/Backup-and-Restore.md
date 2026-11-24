# 数据备份与恢复

## Windows 桌面版备份（最简单）

Windows 桌面版的所有题库数据、数据库、配置和运行日志集中保存在系统应用数据目录：

- 默认路径：`%APPDATA%\Mathlib\data`

关闭 Mathlib 桌面程序后，直接将该目录完整复制备份即可；重装系统或迁移电脑时，把备份目录放回新电脑的 `%APPDATA%\Mathlib\data` 即可完整恢复全部题目、标签和试卷。

## 源码或 Docker 运行的备份

- **本地源码运行**：默认数据库位于 `prisma/dev.db`（以 `.env` 中 `DATABASE_URL` 为准），停止服务后备份数据库文件与 `config/` 目录。
- **Docker 部署**：停止容器后打包挂载的 `data/`、`config/` 与 `docker-compose.yml`、`.env` 文件。
