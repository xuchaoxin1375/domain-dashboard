# 批量粘贴网格滚动与缺字段行补齐/跳过设计

- 状态：Accepted（2027-01-01 用户确认并按此实现、完成自动化/隔离实例/实际入口只读走查；2027-01-01 用户验收通过）
- 日期：2027-01-01
- 关联：[SPEC-0066](../specs/0066-account-paste-skip-and-grid.md)、[SPEC-0069](../specs/0069-account-paste-force-save-missing-credentials.md)、[批量粘贴缺少凭据强制保存设计](account-paste-force-save-missing-credentials.md)、[账号批量粘贴导入与筛选勾选作用域设计](account-batch-paste-import.md)、[账号配置“新增账号配置”入口与单账号/批量双页签设计](account-config-add-flow.md)、[设计令牌与组件规则](../../DESIGN.md)

## 问题

- 批量模式的可编辑网格使用第三方 `react-datasheet-grid`（初始 `height=340`），外层 `.account-paste-grid-wrap` 是弹窗正文中的 flex 子项且在较矮视口会被压缩并 `overflow: hidden` 裁切；内部网格仍按 340px 布局，滚到底部时最后几行落在被裁切区域，用户无法看到或操作底部行。
- 批量组装表当前在任一行缺 `provider` 时直接阻止整批校验；行缺 `account` 或全表无 `account` 也无法进入预览。更新已有账号时缺凭据会被判为无效而不是沿用原凭据，导致“个别行字段不全就整批无法处理”。

## 目标

- 批量网格在 1280×900、1366×768、1280×720 等视口下都按弹窗可用高度布局，内部纵向滚动可到达最后一行，页面与弹窗无横向溢出。
- 缺 provider 时按顶部默认注册商补齐；打开批量模式时默认注册商默认取当前文件页签对应注册商（仍可改为不设置默认或其他注册商）。
- 更新匹配到的唯一已有 live 账号时，缺失的凭据字段尽量由本地原凭据补齐（包含 CSV 已有但粘贴表未提供的凭据列在写回时保留原值）；新账号仍缺必填字段、缺 `account`、缺 provider 且无默认等行在预览中标为“已跳过”并显示原因，不阻断其他完整行校验、勾选和应用（2027-01-01 按 [SPEC-0069](../specs/0069-account-paste-force-save-missing-credentials.md) 增加预览页底栏“重新校验”左侧默认关闭的“不检查完整性并保存”滑动开关与 info 按需说明，可单独放宽仅缺凭据的新账号）。
- 不改变单账号添加、上传覆盖、逐行编辑、批量粘贴的显式勾选与确认作用域、备份/回滚与 Mock 忽略规则；不修改数据库迁移、OpenAPI 形状与账号身份规则。

## 关键决策

### 网格高度随可用空间

- `.account-paste-grid-wrap` 改为弹性填充剩余高度（`flex: 1 1 0`、`min-height: 160px`）。
- `AccountPasteGrid` 用 `ResizeObserver` 测量外层容器内容高度，并把测量值传给 `DataSheetGrid` 的 `height`，避免内部 340px 固定高度与外部裁切不一致；初始/缩放/断点变化后自动更新。
- 较矮视口下允许弹窗正文滚动作为兜底，但网格本身始终有可用的内部滚动视口，最后一行可滚到容器内可见位置。

### 缺字段补齐与跳过

```mermaid
flowchart TD
  A["批量表非空行（空行忽略）"] --> B["provider 为空时用顶部默认注册商补齐"]
  B --> C["组装请求表：始终含 provider/account，其余非空列"]
  C --> D["服务端逐行校验"]
  D --> E{"有 provider + account 且匹配唯一 live?"}
  E -- 是 --> F["缺凭据字段按本地原凭据补齐"]
  F --> G{"补齐后凭据/资料有效?"}
  E -- 否 --> H{"新行凭据完整?"}
  H -- 是 --> I["create"]
  H -- 否 --> J["invalid（已跳过，显示缺失原因）"]
  G -- 是 --> K["update / unchanged"]
  G -- 否 --> J
  F --> L["写回 CSV 时保留未映射的旧凭据列"]
```

- 客户端 `buildPastedAccountTable` 不再因个别行缺 provider/account 阻塞整批：始终输出 `provider`、`account` 两列，其余空列仍自动忽略；全空表、超行数、超单元格长度仍作为输入错误。
- 批量默认注册商在打开新增视图时初始化为当前文件页签对应注册商；用户选择“不设置默认”后，缺 provider 行交由服务端标为跳过。
- 服务端逐行校验保持现有 `AccountPasteAction` 契约：缺必填字段、格式非法、重复 live 等仍为 `invalid`；UI 将 `invalid` 文案显示为“已跳过”，摘要显示“N 个已跳过”，不可勾选但其余 `create/update` 行正常可选、可应用。
- 已有唯一 live 账号的更新行：
  - 粘贴表中存在的凭据列留空时，用本地凭据（`api_key/api_secret/api_token/password/account_id/endpoint/domains` 对应字段）补齐后再校验；OpenProvider 仅在密码与 Token 都为空时沿用原凭据方式。
  - 粘贴表完全缺少某凭据列或必填列时，若该行未显式填写冲突凭据，直接沿用本地凭据与 Wix 域名清单；缺少的凭据列只在内存中补齐，不改变请求表头或 CSV 表头。更新行未明确填写的资料/凭据字段一律保留本地值（2027-01-01 按 [SPEC-0068](../specs/0068-account-paste-provided-fields.md) 扩展）。
  - 写回已有 CSV 时，更新行未提供或留空的旧列复制原行值；与最终凭据方式冲突的旧凭据列除外（如 OpenProvider 密码→Token 时清空旧密码列），保证 CSV 与本地账号一致。
  - 显式填写了非法值（如不支持的 OpenProvider endpoint、非法 Wix 域名）不静默回退为旧凭据，仍标为跳过并显示错误。
- 新账号默认仍必须字段完整；缺凭据或必填字段的行不会写入 CSV 或本地账号，但不会阻止其他行。预览页底栏“重新校验”左侧开启“不检查完整性并保存”后仅放宽“新账号仅缺凭据”（写回 CSV 并创建空凭据本地账号，补齐凭据前外部操作被拦截），缺身份/格式非法/冲突/已有账号缺凭据仍跳过；详见 [批量粘贴缺少凭据强制保存设计](account-paste-force-save-missing-credentials.md)。

## 界面与验证

- 批量模式说明补一句：字段缺失会尽量补齐，仍缺必填字段的行自动跳过，不影响其他完整行。
- 验证覆盖：
  - web 单元测试：`buildPastedAccountTable` 保留缺 provider/account 行、始终输出 provider/account、补齐默认注册商；`account-paste-history` 默认注册商初始化；预览标签“已跳过”。
  - server 测试：缺字段行 invalid 且其他行 create；更新已有账号缺凭据单元格/整列沿用原凭据并写回 CSV；显式非法凭据仍 invalid；新行缺凭据 invalid；Mock 忽略与去重/回滚回归。
  - 隔离实例 E2E：在 1366×768 与 1280×720 增加 15 行后滚轮滚到底部，断言最后一行完整位于网格视口内且可选中；粘贴混合完整/缺 provider/缺凭据/缺 account 行并设置默认注册商，验证预览“已跳过”与可应用行应用后 CSV/本地账号正确；既有 14 项回归。
  - 实际入口只读走查与保模式重启复核。

## 验证记录（2027-01-01）

- 自动化与构建：
  - `pnpm check` 通过：typecheck 全部通过；Biome 仅既有警告（300 warnings/2 infos，未阻断，本次改动文件无新增诊断）；shared 14 文件/83 测试、server 73 文件/538 通过 + 2 既有跳过、desktop 5/21、web 59 文件/315 测试、ops 30、windows 5、electron 6。
  - `pnpm build` 通过：首屏入口 395.27 kB minified / 121.86 kB gzip（≤400/130 kB）。
- 单元/服务端测试：
  - `account-paste.test.ts`：`buildPastedAccountTable` 保留缺 provider/account 行、始终输出 `provider`/`account`、默认注册商补齐；`account-paste-preview.test.ts` 断言不可应用行显示“已跳过”；`account-paste-history.test.ts` 断言新会话默认注册商初始化。
  - `apps/server/test/account-paste.test.ts` 新增 3 项：混合表缺 provider/account/凭据行标为 `invalid` 且其他行正常 `create/update`；已有账号缺凭据单元格/缺凭据列时沿用原凭据，OpenProvider 显式非法 endpoint 仍 `invalid`；应用更新后已有 CSV 保留未映射凭据列（`old-key`/`old-secret`/`keep-key`）且本地账号凭据与 ID 保留。
- 隔离实例端到端（`http://127.0.0.1:18766/`，Playwright Chromium，16 项检查全部通过）：
  - 原 14 项入口/单账号/页签/批量/行编辑回归全部通过（批量默认注册商取当前文件页签：hostiginer → hostinger、namesilo → namesilo）。
  - 缺字段混合粘贴：默认注册商补齐缺 provider 行、得 2 个新建；缺 account/缺凭据行显示“已跳过”与原因（`缺少账号（account）。`、`缺少 api_key。`）不可勾选；更新已有 `alice` 缺 `api_key` 保留 `old-key` 写回 CSV；应用后 CSV 与 live 账号符合预期，缺失行未写入。
  - 滚动：1366×768 与 1280×720 下添加 15 行后滚轮滚到底，断言 `scrollTop+clientHeight >= scrollHeight-2`、最后一行完整位于 `.dsg-container` 可见区域、页面横向溢出 0；截图 `grid-scroll-1366x768.png`、`grid-scroll-1280x720.png`。
  - 隔离日志无 error，无凭据值（`old-key`/`old-secret`/`partial-key` 等）出现。
- 实际入口只读走查（用户 Edge 已登录会话，`http://127.0.0.1:8765/accounts`，构建 `mycbylfu-f1erla8b`）：
  - 打开批量模式确认默认注册商取当前文件页签 Hostinger；添加 15 行（20 行）后滚到底，截图 `actual-grid-scroll-1280.png` 可见第 13–20 行且第 20 行完整、纵向滚动条可达底部。
  - 粘贴只读混合样例并点击“校验并预览”：摘要“2 个新建 / 0 个更新 / 2 个已跳过”，默认注册商把缺 provider 行补成 Hostinger；缺 account/缺凭据两行显示“已跳过”及原因，截图 `actual-preview-missing-1280.png`；未勾选、未点击应用，关闭后检查导入列表无 `readonly_` 探针行写入。
  - 常驻服务保模式重启后 `node scripts/ops.mjs status --json` 为 `running=true`/`status=ok`/`database=ok`/`mode=lan`/`bindHost=0.0.0.0`/`port=8765`/`authMode=password`/`buildChanged=false`，PID 42948 `MainWindowHandle=0`，`webBuildId=mycbylfu-f1erla8b` 与 `apps/web/dist/index.html` 一致，控制台错误 0。
- 未执行/边界：真实配置目录写入未执行（只读预览/校验，未应用）；CSV 保留凭据写回、混合粘贴应用与 `.bak`/回滚在隔离实例与服务端测试验证；真实入口 390 窄屏未验证（隔离 390 既有回归通过）。待用户验收后按仓库规范提交。
