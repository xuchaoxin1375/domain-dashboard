# 批量粘贴动态字段列与可应用行自动勾选设计

- 状态：Accepted（2027-01-01 已按确认实现，并通过自动化、隔离 E2E 与实际入口只读走查；2027-01-01 用户验收通过）
- 日期：2027-01-01
- 关联：[SPEC-0067](../specs/0067-account-paste-smart-columns.md)、[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)、[批量粘贴网格滚动与缺字段行补齐/跳过设计](account-paste-skip-and-grid.md)、[设计令牌与组件规则](../../DESIGN.md)

## 问题

- 批量粘贴网格固定展示 10 个标准字段列，当前注册商通常只需要其中 3–5 列，其余字段列视觉冗余。
- 校验预览后默认所有可应用行均未勾选，新增账号需要逐行手动勾选，批量新增操作多一步。

## 关键决策

### 按当前注册商动态显示列

- 网格内部仍保存完整 10 个标准字段（隐藏列的值与撤销/重做历史不丢失），只改变展示列。
- 展示列按用户关心优先级“账号 → 凭据 → 显示名 → 注册商”排列（显示顺序常量 `ACCOUNT_PASTE_DISPLAY_ORDER`：`account`、`api_key`、`api_secret`、`api_token`、`password`、`account_id`、`endpoint`、`domains`、`label`、`provider`），包含当前默认注册商所需字段，且 `password` 始终作为可填列显示（即使注册商不需要也不隐藏、不阻止录入）：
  - Spaceship / Dynadot：`account`、`api_key`、`api_secret`、`password`、`label`、`provider`
  - Hostinger：`account`、`api_token`、`password`、`label`、`provider`
  - OpenProvider：`account`、`api_token`、`password`、`endpoint`、`label`、`provider`
  - NameSilo / Ultahost：`account`、`api_key`、`password`、`label`、`provider`
  - Wix：`account`、`api_key`、`password`、`account_id`、`domains`、`label`、`provider`
- 默认注册商为空时显示 `account`、`password`、`label`、`provider`；任何在数据中已出现非空值的字段列自动补充显示（例如粘贴表头含 `api_key` 时即使默认注册商是 Hostinger 也会看到该列）。
- 内部存储仍按固定标准模板列顺序保存完整 10 字段，UI 展示顺序与请求表/CSV 既有列映射规则不变。
- 网格工具栏提供“显示全部字段”复选框；勾选时显示全部 10 个标准列，取消后回到当前注册商动态列。关闭/重开新增视图重置为未勾选。
- 切换默认注册商时展示列联动变化；所有隐藏字段的值保留在当前会话的 `pasteEdit.rows` 中，回到对应注册商或勾选“显示全部字段”时可见；提交时仍由 `buildPastedAccountTable` 按非空列组装请求表。
- 表头以中文含义为主、括号内保留 CSV 标准字段名（如 `注册商（provider）`、`账号（account）`、`显示名（label）`、`API Key（api_key）`），列宽按新表头加宽并保持无截断；单元格选中摘要使用同一命名。
- 网格工具栏提供“字段说明”按钮（`aria-expanded` / `aria-controls`），点开复用 `.display-guide` 信息卡逐项说明 10 个字段的含义、必填/可选与适用注册商（明确 `label` 仅作显示名、`password` 仅 OpenProvider 使用），标题显示当前默认注册商；字段顺序保持标准模板顺序不变。

### 校验后自动勾选可应用行

- 校验预览成功后，默认勾选全部可应用行（`action` 为 `create` 或 `update`，无论新建还是更新）；`unchanged`/`deduped`/`invalid`（已跳过）保持不可选。
- 用户仍可手动取消/勾选、全选当前筛选结果或清除选择；重新校验后按最新结果重新自动勾选可应用行。
- 页脚“已选 X · 当前筛选内 Y 参与本次 · 筛选外 Z 不参与”与表头三态复选框、应用按钮继续基于同一选择集合推导；确认/应用请求只包含当前筛选内已勾选的可应用行。

## 验证

- 单元测试：动态列函数各注册商字段集合、空默认与数据自动补列、顺序稳定；`AccountPasteGrid` 隐藏列保留可验证的映射逻辑。
- 隔离 E2E：Hostinger 页签打开批量模式仅显示 `provider/account/label/api_token`；切换 NameSilo 显示 `provider/account/label/api_key`；勾选“显示全部字段”出现 10 列、取消恢复；粘贴含 `api_key` 数据时自动出现对应列；校验后新建+更新自动勾选、已跳过不可选，手动取消后重新校验恢复自动勾选，应用仍按勾选集合写入。
- 实际入口只读走查与现有 16 项 E2E 回归；更新 README/DESIGN/相关设计文档。

## 验证记录（2027-01-01）

- 自动化：`pnpm check` 通过（shared 83、server 538+2 skipped、desktop 21、web 59 文件/316 测试、ops 30、windows 5、electron 6；Biome 仅既有 300 warnings/2 infos）；`pnpm build` 通过（首屏 395.27 kB min / 121.86 kB gzip）。新增 `account-paste.test.ts` 动态列用例覆盖 7 家注册商字段、空默认、数据自动补列与“显示全部字段”。
- 隔离实例 E2E 17 项全部通过：第 17 项断言默认 namesilo 仅显示 `provider/account/label/api_key`，切 spaceship 显示 5 列，勾选“显示全部字段”为 10 列（`5 行 · 10 列`）、取消恢复 5 列，切 hostinger 显示 4 列，粘贴含 `api_key` 数据行后该列自动出现（`5 行 · 5 列`）；第 15 项断言校验预览自动勾选全部新建+更新可应用行（3 行全勾选、摘要 `已选 3`），手动取消 1 行后按钮变“应用所选（2）”，点击“重新校验”后再次自动勾选 3 行并可成功应用（CSV 保留 `old-key`、缺失行未写入）；其余 15 项既有入口/单账号/滚动/批量回归通过；隔离日志无 error/凭据。
- 实际入口只读走查（Edge 已登录会话，`http://127.0.0.1:8765/accounts`，构建 `myccib1d-753oq49v`）：
  - 批量模式默认 Hostinger 显示 `provider/account/label/api_token`（`5 行 · 4 列`）；勾选“显示全部字段”后 `5 行 · 10 列`；切 NameSilo 显示 `provider/account/label/api_key`（`5 行 · 4 列`）；截图 `actual-batch-smart-columns-1280.png`。
  - 粘贴只读混合样例并校验预览：新建行自动勾选、缺字段行“已跳过”不可选，页脚“已选 1 · 当前筛选内 1 参与本次”，未点击应用；截图 `actual-preview-smart-1280.png`；关闭后检查导入列表无 `readonly_` 探针行写入。
  - 控制台错误 0；常驻服务保模式运行（`running=true`/`ok`/`lan`/`0.0.0.0:8765`/`password`/`buildChanged=false`，PID 42092，`MainWindowHandle=0`）。
- 未执行/边界：真实配置目录写入未执行（仅只读校验预览）；更新行自动勾选与 CSV 保留凭据在隔离 E2E/服务端测试验证；真实入口 390 窄屏未验证。待用户验收后按仓库规范提交。

## 表头、字段顺序与字段说明（2027-01-01 二次调整，按用户反馈定稿）

- 问题：
  - 批量网格表头直接显示英文内部字段名，用户看不出 `label` 的用途和 NameSilo 为何没有 `password`。
  - 顶部蓝底说明条默认展开且无法关闭，属于不可关闭的持久信息横幅，不符合渐进披露/通知生命周期规范。
  - 字段顺序沿用固定模板（`provider` 在首位、`label` 在凭据前），不是用户关心的“账号 → 凭据 → 显示名”优先级。
  - 当前注册商不需要 `password` 时隐藏该列，等于阻止用户录入。
- 定稿设计：
  - 表头改为“中文含义（标准字段名）”，列宽按新表头加宽；显示顺序改为 `账号 → 凭据 → 显示名 → 注册商`（`ACCOUNT_PASTE_DISPLAY_ORDER`），`password` 始终作为可填列显示且不阻止录入（即使当前注册商不需要）。
  - 移除批量与单账号页签顶部常驻蓝色 `alert-info` 说明条、网格底部常驻说明段落及工具栏“字段说明”总说明按钮；默认注册商下方仅保留一句简短提示，粘贴操作提示改为行数/列数标签的原生悬停提示（不常驻）。
  - 网格每个可见列表头标题单元格内（中文名 + `ⓘ` 按钮）提供字段级入口：点击以该按钮为锚点打开共享 `AnchoredPopover` 浮层，只展示该字段的名称与说明（含义、必填/可选、适用注册商）；浮层在表格外覆盖显示，不改变网格高度，不触发表格选区，弹窗内限制在 `.modal-body` 边界内滚动。
  - 图标与命中区对齐项目/skill 规范：使用项目统一 `Icon` 组件（Lucide 几何 `info`）`size={16}`（16/18/20 档），表头按钮复用共享 `.th-info` 原语（32×32 命中区，触屏 `pointer: coarse` 44×44 且表头行高同步 44px），浮层关闭按钮 `.filter-help-close` 默认 24×24、触屏 44×44；移除自建图标按钮样式。
  - 桌面悬停预览：仅 `(hover: hover) and (pointer: fine)` 设备启用；悬停 `ⓘ` 约 160ms 打开该字段浮层，移出约 220ms 收起，移入浮层取消收起；悬停预览不抢焦点；点击 `ⓘ` 可固定（或再次点击关闭并回焦），键盘 Enter/Space 与触屏点击走点击打开（聚焦浮层关闭按钮）。
  - 关闭规则：关闭按钮、点击外部、Esc 均关闭；关闭按钮与 Esc 回焦对应表头 `ⓘ` 按钮（仅悬停预览且焦点不在浮层时不强行回焦）；Esc 在捕获阶段被浮层消费，不同时关闭外层新增账号配置弹窗；`aria-expanded`/`aria-controls` 同步到当前表头按钮。
  - 字段说明明确 `label` 仅作显示名、不参与身份匹配；`password` 始终可填、不会阻止应用，OpenProvider 与 API Token 二选一，其他注册商不要求留空即可。
  - 气泡定位边界修复：`useAnchoredPopover` 在原生弹窗内同时按 `.modal-body` 的上下左右边界夹取气泡（横向新增 `leftBoundary` 支持），右列（如 `注册商（provider）`、`Account ID（account_id）`）及窄视口气泡不再超出弹窗/窗口；保留共享 `.glass-panel` 毛玻璃材质与箭头。
- 验证：
  - `pnpm --filter @domain-dashboard/web typecheck` 通过；`pnpm --filter @domain-dashboard/web test -- account-paste.test.ts` 通过（14 项，覆盖各注册商新顺序、`password` 始终可见、显示全部优先顺序与字段说明）；Biome 检查改动文件通过。
  - `pnpm build` 通过（首屏 395.48 kB min / 122.02 kB gzip，预算内）。
  - 隔离实例 E2E 17 项全部通过：第 17 项断言批量视图无 `.alert-info` 常驻条且工具栏无“字段说明”按钮；默认 NameSilo 表头顺序为 `账号（account）/API Key（api_key）/密码（password）/显示名（label）/注册商（provider）`（`5 行 · 5 列`），5 个表头都有字段 `ⓘ` 按钮、按钮命中区 ≥32×32、图标为 16px 且无文本溢出；桌面悬停 `ⓘ` 260ms 打开字段浮层且不抢焦点（未聚焦关闭按钮），移出 380ms 后关闭；再次悬停后点击固定，移出 380ms 仍保持打开，Esc 关闭并回焦该 `ⓘ`；点击“显示名（label）”的 `ⓘ` 打开字段浮层，不在网格内、网格高度不变、浮层可命中、正文含“不参与账号身份匹配”，表头选区摘要不变；Esc 仅关闭浮层、回焦该 `ⓘ` 按钮、外层弹窗仍在且 `aria-expanded` 复位；点击“密码（password）”的 `ⓘ` 显示“不会阻止应用”，关闭按钮关闭并回焦该按钮；显示全部 10 列按优先级排序且横向滚动可看到 `显示名（label）`、`注册商（provider）`；切 Spaceship/Hostinger 顺序与密码列正确；粘贴 `api_key` 数据自动补列（`5 行 · 6 列`）；其余回归通过；隔离日志无 error/凭据。
  - 定位边界专项探测（隔离实例，1280×720/1366×768/1024×768/900×700/800×600/640×700/390×844，默认 NameSilo 与显示全部横向滚动右列）：修复前 `Account ID`/`Endpoint` 气泡右缘超出弹窗（如 1268 > 1230）；修复后所有探测气泡均在视口与弹窗 `.modal-body` 内，无溢出/裁切。
  - 实际入口只读走查（Edge 已登录会话，最终构建 `myce9p78-22u60oxz`）：`namesilo.csv` 批量模式悬停最右列 `注册商（provider）` 的 `ⓘ`，气泡矩形 `[1041,367,1375,465]` 位于弹窗 `[207,43,1387,863]` 与视口 `[1594,906]` 内，`glass-panel` 毛玻璃类保留，内容完整；控制台错误 0；截图 `actual-provider-popover-1280.png`；未写入真实配置；常驻服务保持 `running=true`/`ok`/`lan`/`0.0.0.0:8765`/`password`/`buildChanged=false`。
