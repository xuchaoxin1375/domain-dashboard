## SPEC-0066 批量粘贴网格滚动与缺字段行补齐/跳过

- 状态：Implemented（2027-01-01 已实现并通过自动化、隔离实例与最终构建实际入口只读走查；2027-01-01 用户验收通过）
- 日期：2027-01-01
- 关联：[设计说明](../design/account-paste-skip-and-grid.md)、[账号批量粘贴导入与筛选勾选作用域设计](../design/account-batch-paste-import.md)、[账号配置“新增账号配置”入口与单账号/批量双页签](../specs/0065-account-config-add-flow.md)、SPEC-0064

### 目标与用户结果

- 目标：批量模式编辑网格在较矮视口/多行时能滚动到底部行；批量粘贴中个别行字段缺失时尽量补齐（默认注册商/已有账号原凭据），仍缺必填字段才跳过该行，其余完整行仍可校验、勾选并保存。
- 成功结果：用户在 1366×768/1280×720 等视口添加多行后，滚轮可滚到最后一行并看到/编辑它；粘贴混合数据时缺 provider 自动用当前文件页签注册商或顶部默认补齐，更新已有账号缺凭据沿用本地原凭据，缺 account/新账号缺凭据等行标为“已跳过”且不阻断完整行应用。

### 范围

- 包含：
  - `.account-paste-grid-wrap` 弹性布局与 `AccountPasteGrid` 容器高度测量，网格内部滚动在较矮视口可到达最后一行。
  - 打开“新增账号配置”时批量默认注册商默认取当前文件页签对应注册商（可修改/清空）。
  - `buildPastedAccountTable` 不再因个别行缺 provider/account 阻止整批；始终输出 provider/account 列，其余空列仍忽略。
  - 服务端 `analyzePaste` 对已有唯一 live 账号的缺凭据字段按原凭据补齐/沿用，CSV 写回保留未映射凭据列；缺必填行保持 `invalid` 不阻断其他行。
  - 预览 `invalid` 文案与摘要显示“已跳过”并保留原因；补充批量模式说明。
  - 单元测试、服务端测试、E2E、设计/规格/README/相关设计文档同步。
- 不包含：
  - 不改变单账号添加、上传覆盖、逐行编辑、待移除、全新导入与目录修改。
  - 不改变显式勾选/确认作用域、备份/回滚、Mock 忽略与账号身份规则；不新增/修改数据库迁移与 API 契约形状（`AccountPasteAction` 不新增枚举值）。
  - 不为缺必填字段的新账号生成不完整 CSV 行，不静默覆盖显式填写的非法凭据值。

### 验收条件

- AC-01 [MUST] Given 批量模式编辑网格，When 在 1366×768 与 1280×720 视口添加 15 行并滚动到底部，Then 网格高度随弹窗可用空间调整，内部纵向滚动可到达最后一行，最后一行完整位于网格可见视口内并可选中，弹窗/页面无横向溢出。
- AC-02 [MUST] Given 从某注册商文件页签打开“新增账号配置”切换到批量模式，When 查看默认注册商，Then 默认值取当前文件页签对应注册商（无识别则空），可改为其他注册商或不设置默认；不设置默认时缺 provider 行在预览中标为已跳过并说明缺少注册商。
- AC-03 [MUST] Given 粘贴含完整行、缺 provider 行、缺 account 行、新账号缺必填凭据行的混合表（顶部有默认注册商），When 校验预览，Then 缺 provider 且有默认注册商的行按默认补齐并正常校验；缺 account/新账号缺凭据行显示“已跳过”及原因且不可勾选；其余完整行正常可勾选、应用。
- AC-04 [MUST] Given 粘贴行匹配唯一已有 live 账号且缺凭据字段（单元格留空或粘贴表未提供凭据列，含 Wix 可选域名清单），When 校验并应用，Then 缺失凭据由本地原凭据补齐，行按 update/unchanged 处理；写回已有 CSV 时对应凭据列写入原凭据值（未映射凭据列保留原值），本地账号凭据/ID/域名缓存/同步时间保持；显式填写非法凭据（如非法 endpoint）仍标为已跳过且不写入。
- AC-05 [MUST] Given 批量粘贴预览出现已跳过行，When 查看摘要、行徽标与说明文案，Then 显示“N 个已跳过”/“已跳过”，原因可见，说明注明缺必填字段的行不影响其他完整行；未变化/已去重/已跳过不可应用。
- AC-06 [MUST] Given 实现完成，When 运行 `pnpm check`、`pnpm build`、隔离实例 E2E 与实际入口只读走查，Then 全部测试与首屏预算通过，隔离 E2E 覆盖网格滚动、缺字段补齐/跳过、CSV/备份/本地账号与既有批量流程回归，日志无 error/凭据，常驻服务保模式运行且无控制台错误；设计与规格/README/相关设计同步。

### 风险与恢复边界

- 影响面：`apps/web/src/components/AccountPasteGrid.tsx`、`apps/web/src/components/AccountImportDialog.tsx`、`apps/web/src/lib/account-paste.ts`、`apps/web/src/lib/account-paste-history.ts`、`apps/web/src/lib/import-labels.ts`、`apps/web/src/styles.css`；`apps/server/src/import/account-paste.ts`；测试与文档。不改 shared 契约、OpenAPI 形状与数据库。
- 风险等级：T2/L2（批量粘贴缺字段补齐涉及凭据沿用与 CSV 回写，但复用既有校验/备份/回滚，且不新增动作类型）。
- 恢复边界：回退网页与服务端逻辑即可恢复旧行为；CSV 写入沿用既有 `.bak` 备份与失败回滚，无数据迁移。

### 任务

- T-01：批量网格高度适配与滚动修复
  - AC：AC-01
  - 依赖：无
  - 范围：`AccountPasteGrid.tsx`、`styles.css`
  - 完成：`.account-paste-grid-wrap` 弹性填充，`AccountPasteGrid` 用 `ResizeObserver` 测量高度并传给 `DataSheetGrid`，短视口可滚到底部行
  - 验证：多视口浏览器量测、隔离 E2E
  - 证据：隔离探测 1280×900/1366×768/1280×720：最后一行 bottom 756/648/600 均 ≤ 容器 bottom 757/649/601 且到达 scrollHeight 底部；E2E 第 16 项通过；实际入口 `actual-grid-scroll-1280.png` 可见第 13–20 行
  - 状态：DONE
  - 下一步：待用户验收
  - 阻塞：无
- T-02：缺字段补齐/跳过（客户端表组装、默认注册商、服务端凭据沿用与 CSV 回写、预览文案）
  - AC：AC-02、AC-03、AC-04、AC-05
  - 依赖：无
  - 范围：`AccountImportDialog.tsx`、`lib/account-paste.ts`、`lib/account-paste-history.ts`、`lib/import-labels.ts`、`server/src/import/account-paste.ts`
  - 完成：批量默认注册商取当前文件页签；缺 provider 用默认补齐；更新已有账号缺凭据按本地原凭据补齐并保留未映射 CSV 凭据列；缺必填行显示“已跳过”且不阻断其他行；显式非法凭据仍跳过
  - 验证：web/server 单测、隔离 E2E
  - 证据：`account-paste.test.ts`/`account-paste-history.test.ts`/`account-paste-preview.test.ts` 与 server 新增 3 项测试通过；隔离 E2E 第 15 项（2 新建/1 更新/2 已跳过、`alice` 保留 `old-key` 写回、缺失行未写入）通过；实际入口只读预览 2 新建/2 已跳过无探针写入
  - 状态：DONE
  - 下一步：待用户验收
  - 阻塞：无
- T-03：验证、文档与实际入口走查
  - AC：AC-06
  - 依赖：T-01、T-02
  - 范围：测试/构建/E2E/实际入口、文档同步、常驻服务保模式重启
  - 完成：全部必需 AC 有证据、文档同步、实际入口只读走查与保模式重启复核完成
  - 验证：`pnpm check`、`pnpm build`、隔离 E2E、实际入口只读走查
  - 证据：`pnpm check` 通过（shared 83、server 538+2 skipped、desktop 21、web 59/315、ops 30、windows 5、electron 6；Biome 300 warnings/2 infos）；`pnpm build` 通过（395.27 kB min / 121.86 kB gzip）；隔离 E2E 16 项通过、日志无 error/凭据；最终构建 `mycbylfu-f1erla8b` 实际入口只读走查通过、`lan/password/0.0.0.0:8765`、`buildChanged=false`、PID 42948 `MainWindowHandle=0`、控制台错误 0
  - 状态：DONE
  - 下一步：待用户验收后按仓库规范提交
  - 阻塞：无

### RTM

| AC | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- |
| AC-01 | `AccountPasteGrid.tsx`、`styles.css` | 浏览器量测 + E2E | 隔离 1280×900/1366×768/1280×720 加 15 行滚到底，最后一行完整在容器内、无横向溢出；E2E 第 16 项；实际 `actual-grid-scroll-1280.png` | PASS |
| AC-02 | `AccountImportDialog.tsx`、`account-paste-history.ts`、`account-paste.ts` | 单测 + E2E | `account-paste-history.test.ts` 默认注册商；E2E 默认 namesilo/hostinger 与缺 provider 行补齐；server 缺 provider invalid 用例；实际入口 Hostinger 默认与补齐生效 | PASS |
| AC-03 | `lib/account-paste.ts`、`AccountImportDialog.tsx`、服务端 | 单测 + E2E | web `buildPastedAccountTable` 保留缺字段行/始终输出 provider/account；server 混合表 2 create + 3 invalid；E2E 缺 account/凭据显示“已跳过”与原因且完整行应用生效；实际只读预览 2 新建/2 已跳过 | PASS |
| AC-04 | `server/src/import/account-paste.ts` | server 测试 + E2E | server 更新缺凭据沿用原凭据、OpenProvider 非法 endpoint 仍 invalid、CSV 保留 `old-key`/`old-secret`/`keep-key` 且本地 ID/凭据不变；E2E `alice` 缺 api_key 保留 `old-key` 写回；实际只读未应用 | PASS |
| AC-05 | `import-labels.ts`、`AccountImportDialog.tsx` | 单测 + 走查 | 预览单测断言“已跳过”；隔离与摘要“2 个已跳过”、说明注明不影响完整行；实际截图 `actual-preview-missing-1280.png` | PASS |
| AC-06 | 全仓验证与文档 | `pnpm check`/`pnpm build`/E2E/走查 | 见 T-03 证据；设计/规格/README/DESIGN/既有批量设计/表格 README 已同步；常驻服务保模式运行 | PASS |

### 规格变更记录

- 2027-01-01：创建并确认规则（网格滚动到底部；缺字段能补则补，缺必填才跳过且其他完整行继续保存），进入实现。
- 2027-01-01：完成 T-01–T-03 与验证（`pnpm check`、`pnpm build`、隔离 E2E 16 项、实际入口只读走查与保模式重启），状态改为 Implemented（待用户验收），RTM 全部 PASS。
- 2027-01-01：更新判定的“空值保留旧值”与更新行写回由 [SPEC-0068](0068-account-paste-provided-fields.md) 扩展；本规格的缺凭据补齐、显式非法凭据跳过与不阻断其他完整行的规则不变。
