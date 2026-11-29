# 公开主线维护

`main` 仅包含可公开的应用源码、通用部署示例和开发文档。公开远程名为 `github`。

私有部署文件、实际服务器配置和内部运维文档只存在于受限远程的部署分支。
私有分支从公开提交创建，后续仅将公开主线合入私有分支。禁止反向合并、直接推送私有提交或将私有分支标记为公开发布标签。

## 上传前检查

在每个工作副本启用钩子：

```bash
git config core.hooksPath .githooks
python3 scripts/check-public-history.py main
```

钩子在向 GitHub 上传任何分支或标签前，检查整个历史中的私有文件路径，以及固定公开基线之后的全部可达对象，包括已删除内容、合并父提交和标签说明。
检查会拒绝私有部署文件、实际内网地址、私有服务域名、本机提交邮箱和私钥。
已审阅的文档示例地址仅允许出现在指定示例文件中；新例外需要审阅。
浅克隆会拒绝检查；先运行 `git fetch --unshallow` 补齐历史。

说明：`PUBLIC_BASELINE` 为 `9751f074f713f55add71174ebe4066641ad370f4`（沿用自上游 `wrong-notebook` 仓库的基线提交）。由于本仓库已从 `f48ba2f` 重新初始化提交历史，当前不包含该基线提交，因此脚本会自动回退为检查待推送引用的全部可达对象。

该检查用于阻止常见误推；本地钩子可被绕过，仍需审阅差异并使用密钥扫描工具检查公开历史。
GitHub Actions 是上传后的补充检查。发布前必须在本地或受限流水线完成检查。

## 发布

```bash
git switch main
git pull --ff-only github main
python3 scripts/check-public-history.py main
git push github main
```

版本标签仅指向通过检查的公开提交，并显式推送到 `github`。家庭部署分支的配置和操作流程保留在该私有分支。
