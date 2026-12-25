## SPEC-0020：设置页开放默认列表项目数

- 状态：Implemented（2026-12-20 必需 AC 已实现并通过自动化与实际入口走查，等待用户验收后提交）
- 日期：2026-12-20
- 关联：[设置页面与全量刷新跳过阈值设计](../design/settings-page.md)、[API 契约](../design/api-contract.md)、[DESIGN.md](../../DESIGN.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)
- 说明：本文件兼任 spec 与设计说明，方案、机制图与验收条件统一在此维护，详细页面扩展记录同步到 `docs/design/settings-page.md`。

### 目标与用户结果

- 目标：在设置页开放全局“默认列表项目数”，让用户统一控制所有分页列表默认每页显示多少条，默认 50；各列表仍保留当次切换“每页”的能力。
- 用户/角色：使用本实例 WebUI 的本地管理员，在任意设备上通过设置页调整默认值，并在域名、账号、批次、NS 候选与 OpenProvider 账单等分页列表中获得一致的分页体验。
- 成功结果：
  - 设置页新增“列表显示”分组，提供“默认列表项目数”下拉选择，可选 10 / 20 / 50 / 100，默认 50；保存在服务端 SQLite，对本实例所有设备生效。
  - 未显式选择每页条数时，所有分页列表按已保存的默认值分页；设置读取失败时回退 50，不阻塞列表。
  - 所有分页列表底部均提供“每页”选择器（10 / 20 / 50 / 100），当次切换只影响当前列表且回到第 1 页，不修改已保存的默认值。
  - 域名、账号、批次历史继续用 URL 显式 `pageSize` 支持刷新/返回还原；显式 `pageSize` 优先于已保存默认值。

### 范围

- 包含：
  - 共享设置 schema 与常量：`lists.defaultPageSize`，合法值 `10 | 20 | 50 | 100`，默认 `50`。
  - 服务端 `GET/PATCH /api/v1/settings` 读写、校验、损坏值回退与持久化。
  - 设置页“列表显示”分组、草稿/放弃/保存/保存提示与未保存离开保护接入。
  - 分页列表接入默认值与“每页”选择器：域名、账号、批次历史、批次逐域名结果、NS 候选域名、OpenProvider 账单弹窗；2026-12-25 补充同步范围选择弹层（弹层会话本地分页，关闭重开恢复默认）。
  - 文档、spec 索引、API 契约、设计说明、`DESIGN.md` 与 `README.md` 同步。
- 不包含：
  - 不改变无分页列表：设置页 CSV 原始预览、NameSilo 账单订单列表、注册局查询结果等保持原样。
  - 不改变概览页“需要关注”内部查询（固定取 200 条用于聚合），不新增列表分页能力。
  - 不改变服务端列表 API 在调用方完全省略 `pageSize` 时的默认值或上限（如 `GET /domains` 默认 25、最大 200；批次历史默认 20、最大 100）；该设置治理 WebUI 分页列表的默认展示条数，前端始终显式发送合法 `pageSize`。
  - 不新增任意 key/value 设置接口、数据库迁移、按用户/设备独立偏好或列表排序/筛选默认值。
- 支持范围：当前桌面与窄屏 WebUI、Electron 壳共用同一设置；旧服务端缺少 `lists` 字段时前端回退 50（仅兼容边界，不要求混合版本长期运行）。

### 约束与正确结果依据

- 状态/权限/数据不变量：
  - `lists.defaultPageSize` 只接受整数 `10`、`20`、`50`、`100`；字符串数字、小数、其他整数、空分组、未知字段、空更新均返回 `400 VALIDATION_ERROR`，不静默截断或取整。
  - 未保存过该键时 `GET /settings` 返回 `50` 且不写库；已存值非法时回退 `50`，下次合法保存覆盖该键。
  - 设置保存为事务内局部更新，未提交字段保持原值；未知分组/字段与认证内部键隔离。
  - 单次“每页”切换与 URL `pageSize` 仅覆盖当次列表查看，不得调用 `PATCH /settings`。
  - 合法 URL `pageSize` 仅接受 `10/20/50/100`；非法或历史值（如 25）视为未指定，回退已保存默认值。
  - 页码、范围文案（“第 X–Y 条，共 N 条”）、总页数与实际切片/请求 `pageSize` 保持一致；切换每页条数回到第 1 页；默认值变化导致当前页超界时回到合法页。
- 错误与恢复：
  - 设置加载失败时列表使用 50 作为默认值继续工作；设置页保留原有加载失败重试与草稿保留；
  - 保存失败保留草稿和错误提示，不显示成功；保存中防重入；未保存离开确认保持。
  - 列表超出页数、空态、加载态与失败重试继续按现有页面契约工作。
- 质量目标：不新增外部依赖；不突破前端首屏构建预算；设置页与各列表页 1280 视口及窄屏无页面级横向溢出；控制台无新增未捕获错误；不新增表格列、列宽或单元格样式。
- 正确结果依据：
  - 用户在 2026-12-20 对作用范围与可选值的确认结论；
  - [设置页面设计](../design/settings-page.md) 的服务端设置模型、保存栏与分组扩展方式；
  - [API 契约](../design/api-contract.md) 的设置白名单与校验规则；
  - [DESIGN.md](../../DESIGN.md) 的表单、分页、按钮、响应式与无障碍规则。

### 验收条件

- AC-01 [MUST] Given 设置键未保存、保存过合法值或存储值损坏，When 调用 `GET /api/v1/settings`，Then 分别返回 `lists.defaultPageSize = 50`、已保存值或回退 `50`；Given 通过 `PATCH /api/v1/settings` 提交 `lists.defaultPageSize` 为 `10/20/50/100` 中任意值（可与其他分组同时或单独提交），Then 返回 `200` 与完整设置对象并持久化，重启后仍保持；Given 提交非允许值、字符串数字、小数、空 `lists`、未知字段或空更新，Then 返回 `400 VALIDATION_ERROR` 且不改动已保存设置。
- AC-02 [MUST] Given 打开 `http://127.0.0.1:8765/settings`，When 查看分组导航与“列表显示”分组，Then 显示“默认列表项目数”下拉，选项为 10 / 20 / 50 / 100 条，初始为已保存值（首次默认 50），并有说明文案与 `aria-describedby`；修改后标签旁显示“已保存 N 条”，切换分组保留草稿，“撤销更改”恢复已保存值；保存仅提交变更字段，成功 toast 说明默认每页条数生效，保存失败保留草稿并提示原因；有未保存草稿离开仍触发确认。
- AC-03 [MUST] Given 已保存默认值为 10 / 20 / 50 / 100 中任意值，When 打开域名、账号、批次历史、批次逐域名结果、NS 候选域名、OpenProvider 账单弹窗或同步范围选择弹层且未显式指定每页条数，Then 各列表实际每页条数与范围/页数文案均等于该默认值；设置读取失败时回退 50 且列表仍可用；读取设置期间不按错误默认值展示错误分页结果。
- AC-04 [MUST] Given 任一上述分页列表，When 通过底部“每页”选择器切换为 10 / 20 / 50 / 100，Then 当前列表按新条数重新分页并回到第 1 页（`pageSize` 写 URL 的列表同步写入 URL），不修改已保存设置；Given 域名、账号或批次历史 URL 显式带合法 `pageSize`，When 刷新/返回或已保存默认值改变，Then 仍按该显式值显示；Given URL `pageSize` 非法或为历史值 25，Then 忽略并回退已保存默认值。
- AC-05 [MUST] Given 修改并保存默认值，When 切换到列表页或重新加载，Then 无显式覆盖的列表按新默认值分页，已有显式 URL `pageSize` 的地址保持覆盖；所有列表的范围文案、页码、切片/请求条数与空态一致，切换默认值或每页条数导致页码超界时自动回到合法页。
- AC-06 [MUST] Given 实现完成，When 运行 `pnpm check`、`pnpm build` 并在实际入口 8765 加载最新构建检查设置页与受影响列表，Then 检查与构建退出码为 0、首屏预算通过；实际页面无横向溢出、交互与文案正确、控制台与服务端日志无新增异常；spec 索引、设置设计、API 契约、`DESIGN.md` 与 `README.md` 已同步，未执行项与边界如实记录。

### 风险与恢复边界

- 影响面：共享设置 schema、服务端设置读写、设置页、六个分页列表与对应查询/URL 参数；不涉及数据库迁移、认证、注册商同步、导出文件格式与表格列定义。
- 风险等级：L1（T1，新增持久化偏好与多列表分页默认值；无数据结构迁移，失败可通过回退代码并忽略/重写该设置键恢复）。
- 恢复边界：代码可整体回退；旧版本会忽略 `lists.defaultPageSize` 键，不影响其它设置与数据。若设置值被手工改坏，读取回退 50，下一次保存覆盖为合法值。

### 设计说明

#### 设置模型与 API

- 复用 `settings(key, value)` 表，新增键 `lists.defaultPageSize`，保存规范十进制字符串；无需数据库迁移。
- 共享包新增常量 `LIST_PAGE_SIZE_OPTIONS = [10, 20, 50, 100]`、`DEFAULT_LIST_PAGE_SIZE = 50` 与 `listPageSizeSchema`；`settingsSchema` 与 `settingsUpdateSchema` 新增 `lists.defaultPageSize` 分组，`PATCH` 的“至少一个字段”约束覆盖该字段。
- `GET /api/v1/settings` 返回：

```json
{
  "sync": { "skipFreshMinutes": 0 },
  "domains": { "ignoreAuthFailedAccounts": true },
  "lists": { "defaultPageSize": 50 },
  "accounts": { "directory": "C:/Users/…/deploy_configs/domain_accounts" }
}
```

- `PATCH /api/v1/settings` 接受 `{ "lists": { "defaultPageSize": 20 } }` 或与其他分组组合；服务端校验白名单并事务写入，返回完整设置。
- 服务端读取时先校验字符串规范性（`String(Number(raw)) === raw.trim()`）再走共享枚举校验；缺失、历史值（如 25）、损坏值一律回退 50。

#### Web 默认值与单次覆盖

- 新增共享前端辅助模块 `apps/web/src/lib/list-page-size.ts`：解析合法 `pageSize`、解析默认值（缺失/异常回退 50）、生成统一选项；设置保存在 React Query `["settings"]` 缓存，列表页通过 `useSettings()` 读取。
- 设置首次加载期间，依赖默认条数的分页请求保持等待（列表显示加载态）；设置失败时按 50 继续；显式 URL/本地每页覆盖不依赖默认值。
- 列表接入矩阵：

| 列表 | 原默认 | 新默认 | 单次覆盖载体 | 选项 |
| --- | ---: | --- | --- | --- |
| 域名 `/domains` | 25 | 设置值（默认 50） | URL `pageSize` + 底部“每页” | 10/20/50/100 |
| 账号 `/accounts` | 10 | 设置值（默认 50） | URL `pageSize` + 底部“每页” | 10/20/50/100 |
| 批次历史 `/nameservers/batches` | 20（固定） | 设置值（默认 50） | URL `pageSize` + 底部“每页”（新增） | 10/20/50/100 |
| 批次逐域名结果 `/nameservers/batches/:id` | 50（固定） | 设置值（默认 50） | 本地每页状态 + 底部“每页”（新增） | 10/20/50/100 |
| NS 候选域名 `/nameservers/change` | 10（固定） | 设置值（默认 50） | 本地每页状态 + 底部“每页”（新增） | 10/20/50/100 |
| OpenProvider 账单弹窗 | 10（每视图） | 设置值（默认 50） | 每视图本地每页状态 + 底部“每页” | 10/20/50/100 |
| 同步范围选择弹层（2026-12-25 新增） | 无（全量展示） | 设置值（默认 50） | 弹层会话本地每页状态 + 底部“每页” | 10/20/50/100 |

- 域名/账号/批次历史 URL 解析：`pageSize` 只接受共享四档；非法值忽略。切换每页/筛选/搜索/排序时回第 1 页；清理筛选保留当前显式或默认每页条数。默认值变化导致 URL 页码超界且查询成功后回到合法末页。
- 批次逐域名结果与 NS 候选域名的每页选择为页面本地状态，不写入服务端设置；OpenProvider 账单保留每个视图各自的页码与每页条数，未手动切换过的视图跟随已保存默认值；同步范围选择弹层（[SPEC-0006](0006-sync-scope-selection.md) AC-12）在弹层会话内跟随默认值并可当次切换，关闭重开恢复默认且不调用 `PATCH /settings`。
- 设置页保存成功更新 `["settings"]` 查询缓存，通知文案说明“分页列表默认每页显示 N 条”；无需失效列表查询缓存，列表页下次按新默认值请求。

#### 机制图

```mermaid
flowchart TB
  U["设置页 · 列表显示"] -->|"选择 10/20/50/100 条"| D["设置草稿与未保存提示"]
  D -->|"保存设置 PATCH /api/v1/settings"| API["Settings API：Zod 白名单校验"]
  API --> DB[("settings 表：lists.defaultPageSize")]
  DB --> GET["GET /api/v1/settings"]
  GET --> CACHE["前端 settings 查询缓存"]
  CACHE --> DEF["列表默认每页条数（缺失/失败回退 50）"]
  URL["URL 显式 pageSize（域名/账号/批次历史）"] --> RES{"当次是否显式指定？"}
  LOCAL["当次“每页”选择（本地状态）"] --> RES
  DEF -->|"未指定"| EFF["有效每页条数"]
  RES -->|"已指定且合法"| EFF
  EFF --> LIST["分页请求 / 切片 / 范围与页码文案 / 切页回第 1 页"]
```

### 任务

- T-01：扩展共享设置契约与服务端读写，完成持久化与校验。
  - AC：AC-01
  - 依赖：无
  - 范围：`packages/shared/src/settings.ts`、`packages/shared/src/settings.test.ts`、`apps/server/src/settings/service.ts`、`apps/server/test/settings.test.ts`、`apps/server/test/sync-runs.test.ts`
  - 完成：设置响应默认含 `lists.defaultPageSize: 50`；合法值可局部更新并持久化；非法/未知/空更新拒绝；损坏值回退 50。
  - 验证：`pnpm --filter @domain-dashboard/shared test`、`pnpm --filter @domain-dashboard/server test`
  - 证据：E1（shared 32 项、server 375 项通过 + 2 项既有 skip；settings API 覆盖默认 50、10/20/50/100 持久化、重启保持、非法值/空分组/未知字段 400、损坏值回退 50 后覆盖）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：实现设置页“列表显示”分组与六个分页列表的默认值/“每页”覆盖。
  - AC：AC-02、AC-03、AC-04、AC-05
  - 依赖：T-01
  - 范围：`apps/web/src/pages/SettingsPage.tsx`、`apps/web/src/lib/list-page-size.ts`、`apps/web/src/api/queries.ts`、`apps/web/src/pages/DomainsPage.tsx`、`apps/web/src/pages/AccountsPage.tsx`、`apps/web/src/pages/NameserverBatchesPage.tsx`、`apps/web/src/pages/NameserverBatchPage.tsx`、`apps/web/src/pages/NameserverWizardPage.tsx`、`apps/web/src/components/OpenproviderBillingDialog.tsx`、`apps/web/src/styles.css`、相关 web 测试
  - 完成：设置页可保存 10/20/50/100 默认值；所有分页列表按默认值分页并支持当次每页切换；URL 显式 `pageSize` 优先；无新增表格列或一次性表格样式。
  - 验证：`pnpm --filter @domain-dashboard/web test`、类型检查与浏览器实际入口走查
  - 证据：E1（web 63 项通过，含新增 list-page-size 测试）；E3（实际 8765 临时回环免密走查：Phase A 37/37、Phase B 23/23、补充复拍账单与 NS 向导表尾 2 项均通过；截图见外部证据目录）
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：同步文档与索引，完成全量门禁与实际入口验收。
  - AC：AC-06
  - 依赖：T-01、T-02
  - 范围：`docs/specs/0020-default-list-page-size.md`、`docs/specs/README.md`、`docs/design/settings-page.md`、`docs/design/api-contract.md`、`DESIGN.md`、`README.md`
  - 完成：`pnpm check`、`pnpm build` 通过；实际入口 8765 重启加载最新构建并完成设置页与列表走查；文档一致。
  - 验证：`pnpm check`、`pnpm build`、实际入口浏览器走查
  - 证据：E1（`pnpm check` 退出码 0；`pnpm build` 退出码 0，首屏预算 366.01 kB / 113.01 kB gzip）；E3（临时回环免密 8765 走查通过后已恢复 `http://192.168.1.23:8765/` 局域网+密码模式，`startedAt=2026-12-20T10:05:14.501Z`、`buildChanged=false`、`webBuildId=mxvojn7d-r50bxze9`、`/settings` 200 且 `no-store`、DB `lists.defaultPageSize=50`）
  - 状态：VERIFIED
  - 下一步：等待用户验收后提交
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 本 spec 设置模型与 API | `packages/shared/src/settings.ts`、`apps/server/src/settings/service.ts`、`apps/server/src/routes/settings.ts` | test | E1：shared 32 项、server 375 项通过；E3：实际 8765 API GET 默认 50、PATCH 非法值 25/200/字符串/空分组均 400 `VALIDATION_ERROR` 且设置保持 50；UI 保存 20 后重启服务仍为 20 | PASS |
| AC-02 | 本 spec 设置页交互与设置页设计 | `apps/web/src/pages/SettingsPage.tsx`、`apps/web/src/styles.css` | test/manual | E3：Phase A 设置页检查全部通过（四分组导航、默认 50、四档选项、单位/帮助文案、草稿/分组切换/撤销、失败保留草稿、保存 toast 与未保存离开保护、1280/390 无横向溢出）；截图已实际查看 | PASS |
| AC-03 | 用户确认的作用范围与列表矩阵 | `apps/web/src/lib/list-page-size.ts`、六个分页列表 | test/manual | E3：保存 20 后域名 20 行、账号 20 行、批次历史 20 行、批次逐域名结果 20 行、NS 候选项 20 条、OpenProvider 账单请求 `limit=20`；恢复 50 后各列表回到 50（账单用只读响应桩验证 UI 请求，未额外调用上游） | PASS |
| AC-04 | 本 spec 单次覆盖规则 | 六个分页列表的“每页”选择器与 URL/本地状态 | test/manual | E3：六列表“每页”四档切换均生效且回第 1 页；域名/账号/批次历史写 URL 并刷新还原；显式 `pageSize=10` 不被保存默认值覆盖；`pageSize=25` 历史值忽略并回退 20；切换每页后 API 设置仍为 20；账单切换 10 请求 `limit=10&offset=0` | PASS |
| AC-05 | 本 spec 默认值生效与边界 | 列表分页计算、设置缓存与页码收敛 | test/manual | E3：范围/页码/切片与实际 `pageSize` 一致；域名越界 `page=999` 收敛到末页 112；修复批次历史与 NS 向导在请求 pending 时把页码重置为 1 的既有收敛问题，批次历史 `pageSize=10&page=3` 刷新保持、NS 向导下一页显示 11–20；跨重启持久化通过 | PASS |
| AC-06 | 项目交付门禁 | 全量变更与文档 | build/manual | E1：`pnpm check` 退出码 0（Biome 0 error，仅既有 warning/info）；`pnpm build` 退出码 0，首屏预算 366.01 kB / 113.01 kB gzip；E3：实际 8765 临时走查通过并恢复 LAN+密码实例，最新 `webBuildId` 与 health/`/settings` 一致，服务端日志无 5xx/error（除既有 `DD_AUTH_MODE=off` 提示）；文档与索引已同步 | PASS |

### 验证结果

- 环境：Windows 11 + PowerShell；Node.js 24.x、pnpm 12.x；Playwright Python Chromium headless。证据目录（仓库外）`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-default-list-size/`：`phase_a.py`、`phase_a_results.json`（37/37 通过）、`phase_b.py`、`phase_b_results.json`（23/23 通过）、`shots/`（已实际查看 1280 设置页默认/草稿/保存截图、域名、账号、批次历史、批次详情默认与每页 10、NS 向导与表尾、OpenProvider 账单弹窗、390 设置页与批次表尾）。
- 自动化：`pnpm check` 退出码 `0`：shared 32、server 375 通过 + 2 项既有 skip、desktop 21、web 63、ops 30、windows 5、electron 6；`pnpm build` 退出码 `0`，`apps/web/scripts/check-budget.mjs` 通过。
- 实际入口 8765：先以 `--no-lan` + `DD_AUTH_MODE=off` 在同一端口和同一数据目录完成只读/设置走查；期间重启服务验证默认值跨重启持久化（20 → 重启后仍 20）。走查结束恢复 `node scripts/ops.mjs start --lan --port 8765`：`mode=lan`、`authMode=password`、`bindHost=0.0.0.0`、`startedAt=2026-12-20T10:05:14.501Z`、`buildChanged=false`、`webBuildId=mxvojn7d-r50bxze9`，`/settings` 返回 `200` + `Cache-Control: no-store`，本机与 `http://192.168.1.23:8765/api/v1/health` 均为 `ok`，DB 中 `lists.defaultPageSize=50`、原 `sync.skipFreshMinutes=5` 保持不变。
- 边界与说明：OpenProvider 账单弹窗分页使用只读响应桩验证前端默认值、`limit` 请求与每页切换，避免对真实账号产生额外上游请求；服务端 OpenProvider 列表测试覆盖实际接口映射。设置保存失败通过拦截 PATCH 返回 500 模拟，产生一条预期内的浏览器资源 500 控制台消息，其余阶段 1280/390 控制台与页面错误均为 0。UI 走查在临时回环免密实例上完成，恢复后的 LAN 密码模式实例未用真实密码重复登录点击（沿用既有验收方式），已核对健康、页面 HTML、构建标识与持久化设置值。未在 macOS/Linux 或 Electron 壳执行本轮 UI 走查。
- 走查期间修复：批次历史与 NS 向导的页码收敛 effect 原先在分页查询尚未返回（`data` 为空）时把 `page`/`candidatePage` 重置为 1，导致 URL 显式页码刷新丢失或点击下一页失败；现仅在有响应数据时收敛，避免分页状态被加载态破坏。

### 规格变更记录

- 2026-12-20：创建规格与设计说明；用户确认作用于所有分页列表，合法值为 10 / 20 / 50 / 100，默认 50，单次每页切换或 URL 显式 `pageSize` 仅覆盖当次查看。
- 2026-12-20：实现并验证；补充修复批次历史与 NS 向导在查询加载期间误重置页码的问题（不改动 AC 契约，仅确保 AC-04/AC-05 的 URL 还原与翻页正确）。
- 2026-12-25：同步范围选择弹层接入默认列表每页条数与当次“每页”选择（[SPEC-0006](0006-sync-scope-selection.md) AC-12）；同步更新适用列表矩阵与设计说明，其余分页规则不变。
