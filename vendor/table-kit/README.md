## vendor/table-kit

本目录保存共享表格套件 `@table-kit/*` 的本地打包产物，使 `domain-dashboard` 单独克隆后无需同级源码仓库即可安装与构建。

当前版本：`0.2.1`（`@table-kit/core`、`@table-kit/ui`、`@table-kit/presets`）。

更新步骤：

1. 在 `table-kit` 仓库执行 `pnpm pack:packages`，生成 `dist-packages/*.tgz`。
2. 将新的三个 tarball 复制到本目录，并同步更新 `apps/web/package.json` 与根 `pnpm-workspace.yaml` 中的文件名与 `overrides`。
3. 在仓库根执行 `pnpm install` 更新锁文件，运行 `pnpm check`、`pnpm build` 并按实际入口走查。
4. 包版本升级时同步更新本说明中的版本号。

发布到 npm 或私有 registry 后，可把 `file:` 依赖与 `overrides` 替换为常规 semver 版本并删除本目录。
