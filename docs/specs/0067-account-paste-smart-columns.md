## SPEC-0067 批量粘贴动态字段列与可应用行自动勾选

- 状态：Implemented（2027-01-01 已实现并通过自动化、隔离 E2E 与实际入口只读走查；2027-01-01 用户验收通过）
- 日期：2027-01-01
- 关联：[设计说明](../design/account-paste-smart-columns.md)、[账号批量粘贴导入与筛选勾选作用域设计](../design/account-batch-paste-import.md)、SPEC-0064、SPEC-0066

### 目标与用户结果

- 目标：批量网格按当前默认注册商只显示相关字段列（保留 provider 列与“显示全部字段”入口），减少无关列；校验预览后自动勾选所有可应用行（新建和更新），减少手动勾选。
- 成功结果：从 Hostinger 页签进入批量模式显示 account/api_token/password/label/provider（账号 → 凭据 → 显示名 → 注册商）；切换 NameSilo 自动切到 account/api_key/password/label/provider；`password` 始终可填且不阻止录入；需要其他字段时可勾选“显示全部字段”；校验后新建与更新行自动勾选，已跳过/未变化/已去重仍不可选。

### 范围

- 包含：
  - `account-paste.ts` 新增动态可见字段计算（按默认注册商字段集 + 数据中非空字段自动补充 + 顺序遵循标准模板）。
  - `AccountPasteGrid` 支持“全部模板列 + 可见列”映射，隐藏列的值保留在完整行数组中；工具栏新增“显示全部字段”复选框；粘贴/选区/撤销重做映射到模板列。
  - `AccountImportDialog` 校验成功后自动勾选 `create` 与 `update` 行；重新校验重置自动选择；手动取消/勾选保留。
  - 相关测试、E2E、设计/规格/README/DESIGN/既有批量设计文档同步。
- 不包含：
  - 不改服务端接口、共享契约、CSV 写入/备份/回滚/缺字段补齐规则与预览结果表列。
  - 不改单账号添加、上传覆盖、逐行编辑、待移除、全新导入。
  - 不持久化“显示全部字段”偏好到 localStorage/刷新后；关闭新增视图重置。

### 验收条件

- AC-01 [MUST] Given 批量模式默认注册商为 Hostinger/NameSilo/Spaceship/Wix/OpenProvider/Ultahost/Dynadot 任一，When 打开或切换默认注册商，Then 网格可见列按“账号 → 凭据 → 显示名 → 注册商”优先级展示当前注册商字段且始终包含 `password`（Hostinger=`account/api_token/password/label/provider`、NameSilo/Ultahost=`account/api_key/password/label/provider`、Spaceship/Dynadot 增加 `api_secret`、Wix=`account/api_key/password/account_id/domains/label/provider`、OpenProvider=`account/api_token/password/endpoint/label/provider`），列顺序稳定，非可见字段的值保留；当前注册商不需要 `password` 时仍可填写且不被阻止。
- AC-02 [MUST] Given 默认注册商为空，When 打开批量模式，Then 显示 `account`、`password`、`label`、`provider`；粘贴或编辑某隐藏字段产生非空值时该列自动显示；勾选网格工具栏“显示全部字段”按同一优先级显示全部 10 列，取消恢复动态列；关闭/重开新增视图重置为未勾选。
- AC-03 [MUST] Given 批量粘贴校验返回 `create`、`update`、`unchanged`、`deduped`、`invalid` 混合行，When 进入预览，Then 所有 `create`/`update` 行自动勾选（摘要/复选框/应用按钮计数一致），不可应用行不可选；用户取消某行后保持取消，重新校验后按最新可应用行重新自动勾选；仅当前筛选内已勾选可应用行参与确认与应用。
- AC-04 [MUST] Given 实现完成，When 运行受影响单测、`pnpm check`、`pnpm build`、隔离 E2E 与实际入口只读走查，Then 全部通过；隔离 E2E 覆盖动态列、显示全部字段、自动勾选/取消/重校验、应用集合与既有流程回归；日志无 error/凭据，常驻服务保模式运行且无控制台错误。
- AC-05 [MUST] Given 批量网格可见，When 查看表头或操作表头标题单元格内的字段 `ⓘ` 按钮，Then 表头以中文含义为主并在括号内保留标准字段名（如 `显示名（label）`、`API Key（api_key）`）且不截断；每个可见列表头标题单元格内有复用 `.th-info`（32×32，触屏 44×44）与 16px 图标的 `ⓘ` 按钮；桌面悬停约 160ms 预览、移出约 220ms 收起且移入浮层保持，点击可固定/关闭，键盘与触屏点击可打开；字段浮层在表格外按需打开（不改变网格高度、不触发表格选区、悬停不抢焦点），展示该字段含义/必填/适用注册商（`label` 仅显示名不参与身份匹配，`password` 始终可填且不阻止应用）；批量/单账号页签无默认展开且不可关闭的顶部说明条，工具栏无“字段说明”总说明按钮，粘贴操作提示仅在行数/列数标签悬停提示中；点外/Esc/关闭按钮关闭并回焦对应 `ⓘ` 按钮，Esc 不关闭外层弹窗。

### 任务

- T-01：动态可见字段与网格列映射
  - AC：AC-01、AC-02
  - 依赖：无
  - 范围：`lib/account-paste.ts`、`AccountPasteGrid.tsx`、`AccountImportDialog.tsx`、`styles.css`
  - 完成：动态列计算、隐藏列保留完整 10 字段、可见列切换重挂载网格、工具栏“显示全部字段”、粘贴/选区映射
  - 证据：`account-paste.test.ts` 动态列用例覆盖 7 家注册商/空默认/数据自动补列/显示全部；隔离 E2E 第 17 项通过；实际入口只读确认 Hostinger/NameSilo/全部字段切换
  - 状态：DONE
  - 下一步：待用户验收
  - 阻塞：无
- T-02：可应用行自动勾选
  - AC：AC-03
  - 依赖：无
  - 范围：`AccountImportDialog.tsx`、测试
  - 完成：校验成功后自动勾选全部 create/update 行；重新校验重置；手动调整保留
  - 证据：隔离 E2E 第 15 项（3 行可应用自动勾选、取消 1 行后应用所选（2）、重新校验后再次全勾选、应用成功）；实际入口只读预览新建行自动勾选、“已选 1”与不可用行禁用
  - 状态：DONE
  - 下一步：待用户验收
  - 阻塞：无
- T-03：验证与文档
  - AC：AC-04
  - 依赖：T-01、T-02
  - 范围：测试/构建/隔离 E2E/实际入口、文档同步、保模式重启
  - 完成：最终 `pnpm check`、`pnpm build`、隔离 17 项 E2E、实际入口只读走查与文档同步完成
  - 证据：`pnpm check` 通过（shared 83、server 538+2 skipped、desktop 21、web 59 文件/316 测试、ops 30、windows 5、electron 6；Biome 300 warnings/2 infos）；`pnpm build` 通过（395.27 kB min / 121.86 kB gzip）；隔离 E2E 17 项通过且日志无 error/凭据；最终构建 `myccib1d-753oq49v` 实际入口只读走查通过、模式保持 `lan/password/0.0.0.0:8765`、`buildChanged=false`、PID 42092 `MainWindowHandle=0`、控制台错误 0
  - 状态：DONE
  - 下一步：待用户验收后按仓库规范提交
  - 阻塞：无
- T-04：表头中文化、字段优先级排序、密码列常显与表头单元格内字段 `ⓘ` 说明
  - AC：AC-01、AC-02、AC-05
  - 依赖：无
  - 范围：`lib/account-paste.ts`、`AccountPasteGrid.tsx`、`AccountImportDialog.tsx`、`useAnchoredPopover.ts`、`styles.css`、测试/文档
  - 完成：`accountPasteFieldHeader`/`ACCOUNT_PASTE_FIELD_HELP`/`ACCOUNT_PASTE_DISPLAY_ORDER`；网格表头与列宽、账号→凭据→显示名→注册商顺序、`password` 始终可见；移除顶部常驻说明条与工具栏总说明；每个可见表头标题单元格内 `ⓘ` 按钮复用共享 `.th-info`（32×32，触屏 44×44）与项目 `Icon` 16px + 共享 `AnchoredPopover` 字段浮层（弹窗内限制 `.modal-body` 边界滚动、点外/Esc/关闭按钮回焦、`aria-expanded` 同步、关闭按钮 24px/触屏 44px）；选区摘要同步命名
  - 证据：web 定向 typecheck 与 `popover-position.test.ts`+`account-paste.test.ts`（22 项）通过；`pnpm build` 通过（395.65 kB min / 122.03 kB gzip）；隔离 E2E 17 项通过（第 17 项断言无常驻说明条/无工具栏说明、5 个表头 ⓘ 命中区 ≥32×32/图标 16px/无文本溢出、桌面悬停预览 260ms 打开且不抢焦点/移出 380ms 关闭/点击固定后移出保持/Esc 回焦、字段浮层不在网格内且不改网格高度、选区不变、关闭按钮回焦且外层弹窗保留、show-all 顺序与切注册商/自动补列）；定位边界探测覆盖 7 组视口与右列无溢出/裁切；实际入口（构建 `myce9p78-22u60oxz`）NameSilo 只读走查通过（`注册商（provider）` 气泡在弹窗与视口内、`glass-panel` 保留），截图 `actual-provider-popover-1280.png`、`actual-header-hover-1280.png`、`actual-header-info-final-1280.png`、`actual-header-info-popover-1280.png`
  - 状态：DONE
  - 下一步：待用户验收后按仓库规范提交
  - 阻塞：无

### RTM

| AC | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- |
| AC-01 | `account-paste.ts`、`AccountPasteGrid.tsx` | 单测 + E2E | 单测覆盖 7 家注册商新顺序与 `password` 常显；E2E 第 17 项与实际入口确认 NameSilo 5 列 `account/api_key/password/label/provider`、Spaceship/Hostinger 顺序与自动补列 | PASS |
| AC-02 | `AccountPasteGrid.tsx`、`AccountImportDialog.tsx` | 单测 + E2E | 单测覆盖空默认 `account/password/label/provider`、数据自动补列与 showAll 优先顺序；E2E 第 17 项“显示全部字段”10 列/取消恢复/粘贴 `api_key` 自动出现；实际入口只读确认 | PASS |
| AC-03 | `AccountImportDialog.tsx` | 单测 + E2E | E2E 第 15 项校验后 3 个可应用行自动勾选、摘要 `已选 3`、取消 1 行后应用所选（2）、重新校验后恢复全勾选并成功应用；实际入口只读预览新建行自动勾选、已跳过不可选 | PASS |
| AC-04 | 全仓验证与文档 | `pnpm check`/`pnpm build`/E2E/走查 | 见 T-03 证据；DONE | PASS |
| AC-05 | `account-paste.ts`、`AccountPasteGrid.tsx`、`useAnchoredPopover.ts` | 单测 + 构建 + E2E + 走查 | 单测覆盖 10 个中文字段头与说明非空；E2E 第 17 项与实际入口确认无顶部说明条/无工具栏总说明、每列表头 ⓘ 可开字段浮层、浮层不改网格高度且不触发选区、Esc/关闭按钮回焦；截图 `actual-header-info-batch-1280.png`、`actual-header-info-popover-1280.png` | PASS |

### 规格变更记录

- 2027-01-01：创建并确认（按当前默认注册商动态显示列 + 显示全部字段；校验后新建和更新均自动勾选可应用行），进入实现。
- 2027-01-01：完成 T-01–T-03 与验证，状态改为 Implemented（待用户验收），RTM 全部 PASS。
- 2027-01-01：按用户反馈补充 AC-05 与 T-04：表头“中文含义（标准字段名）”与工具栏“字段说明”信息卡；字段集合与顺序依据不变。
- 2027-01-01：按用户二次反馈修订 AC-01/AC-02/AC-05：默认列按“账号 → 凭据 → 显示名 → 注册商”排序；`password` 始终作为可填列显示且不阻止录入；移除默认展开且不可关闭的顶部说明条；字段说明改为表格外按需锚定浮层（不占网格高度，点外/Esc/关闭按钮关闭并回焦，弹窗内限制在正文区域滚动）。
- 2027-01-01：按用户三次反馈修订 AC-05：移除工具栏“字段说明”总说明与操作提示面板，改为每个可见列表头标题单元格内 `ⓘ` 字段说明按钮，点击打开该字段的锚定浮层；粘贴操作提示改为行数/列数标签的原生悬停提示（不常驻）。
- 2027-01-01：按用户图标规范反馈对齐：字段 `ⓘ` 使用项目统一 `Icon` 组件 16px（16/18/20 档），按钮复用共享 `.th-info`（32×32 命中区，触屏 44×44），浮层关闭按钮 `.filter-help-close` 默认 24×24、触屏 44×44，移除自建 `.account-paste-grid-info-btn` 样式。
- 2027-01-01：按用户桌面体验反馈补充悬停预览：桌面 `(hover: hover) and (pointer: fine)` 悬停 `ⓘ` 约 160ms 打开字段浮层、移出约 220ms 收起、移入浮层保持、悬停不抢焦点；仍保留点击固定/关闭、键盘 Enter/Space 与触屏点击打开，不将 hover 作为唯一入口。
- 2027-01-01：修复部分提示气泡溢出弹窗/窗口：`useAnchoredPopover` 在原生弹窗内按 `.modal-body` 左右边界夹取（`computeAnchoredPopoverHorizontal` 新增可选 `leftBoundary`），保留 `.glass-panel` 毛玻璃背景；新增单测与 7 组视口探测。
- 2027-01-01：字段说明文案随 [SPEC-0068](0068-account-paste-provided-fields.md) 补充“更新时留空保留本地值”，并移除编辑视图对已删除的工具栏总说明的引用；表头 `ⓘ` 结构、悬停/点击与气泡行为不变。
