# 域名搜索词与条件筛选输入规范化设计

- 状态：Accepted（2026-12-28 用户确认“顶层搜索 + 条件筛选”方案；实现与验证完成，待用户验收）
- 日期：2026-12-28
- 关联：[SPEC-0054](../specs/0054-domain-search-normalization.md)、[域名列表双筛选入口与可复用筛选原语设计](dual-filter-entry.md)、[本地未收录域名的注册局参考设计](unlisted-domain-registry-reference.md)、[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[设计令牌与组件规则](../../DESIGN.md)

## 目标与范围

- 用户经常直接粘贴域名链接或带 `www.` 的地址搜索；当前顶层搜索把原始输入整串做子串匹配，条件筛选也按原值匹配，导致 `https://www.baidu.com` 查不到已收录的 `baidu.com`。本设计让顶层搜索框与条件筛选的“域名”文本字段共享同一套规范化规则，并在界面明确显示实际匹配词。
- 覆盖范围（用户已确认“顶层搜索 + 条件筛选”）：顶层 `q` 作用于列表/总数、分面计数、统计、筛选导出与“仅看已选”客户端过滤；条件筛选仅对 `domain` 字段的文本值生效，支持 `contains`/`equals`/`startsWith`/`endsWith` 四种操作符；`status`/`accountStatus`/`provider`/`account`/`expiry` 及其他结构化条件不变。
- URL 与 API 请求保留用户原始 `q` / `condition` 值，不追写规范化结果；列表、分面、统计、导出、仅看已选与界面提示在读取时用共享纯函数计算一致的有效词。
- 不新增数据库字段、迁移、API 参数或响应字段；不做模糊搜索、拼写纠错、分词或搜索排序调整；不改变列头值筛选、账号页条件筛选或“本地未收录域名注册局参考”的既有流程（其候选本身已使用同一规范化函数）。

## 参考实现与复用清单

| 项目 | 参考实现 / 复用原语 | 用途与差异 |
| --- | --- | --- |
| 域名输入规范化 | `packages/shared/src/domains.ts` 的 `normalizeDomainName`、`packages/shared/src/domains.test.ts`；`apps/server/src/whois/lookup.ts` 的 `normalizeWhoisInput`；`apps/web/src/lib/registry-reference.ts` 的 `deriveRegistryReferenceCandidate` | 直接复用既有规范化规则与测试基线，新增搜索解析包装，不另写一套 URL 解析；注册局参考候选继续使用 `normalizeDomainName` |
| 条件筛选匹配与摘要 | `packages/shared/src/domain-filter-conditions.ts` 的 `matchesDomainConditionState`、`domainFilterConditionSummary`、`domainTextConditionSql`（服务端对应实现） | 共享层统一计算 `domain` 字段有效值；不改变通用条件模型、校验规则和 URL 编码 |
| 服务端查询 | `apps/server/src/domains/query.ts` 的 `domainWhere`、`domainConditionSql`、`domainTextConditionSql`、`getDomainFacets`、`getStats`、`listAllDomainsForExport` | 只在 `domainWhere` 的 `q` 与 `domainConditionSql` 的域名字段接入共享函数，列表/分面/统计/导出自动保持一致 |
| 客户端筛选 | `apps/web/src/lib/domain-filters.ts` 的 `matchesDomainClientFilters`、`readDomainFilterState`；`apps/web/test/domain-filters.test.ts` | 仅看已选改用同一共享函数，与服务端 AND/OR 与文本比较口径一致 |
| 搜索与条件 UI | `DomainsPage` 的搜索框/窄屏 `FilterBottomSheet`/chips/空态、`FilterConditionsPanel`、`FilterConditionChips`、现有 `Chip`、`.chip`、`.filter-condition-note`/`.filter-condition-hint`、`.toolbar-sheet-hint` | 复用现有控件与样式，只增加可选摘要/提示回调与必要的小范围共享样式（如 chip 内说明与省略），不新建近似筛选器或表格样式 |
| 空态与未收录流程 | `DomainsPage` 的 `EmptyState` 与 `UnlistedDomainRegistryReference`，`deriveRegistryReferenceCandidate` | 空态文案补充规范化说明；注册局参考继续按规范化后的单个域名候选工作，不改变其网络查询规则 |

## 规范化规则

共享函数 `normalizeDomainSearch(value: string): DomainSearchNormalization` 返回：

```ts
interface DomainSearchNormalization {
  raw: string; // trim 后的原始输入
  term: string; // 实际用于子串匹配的有效词
  normalized: boolean; // 是否发生了超出大小写/首尾空白的变化
}
```

- 输入先 `trim`；空白输入返回 `term: ""`、`normalized: false`，查询不附加关键词约束。
- 非空输入调用现有 `normalizeDomainName(raw)`：成功时 `term` 为其结果（已转小写并剥离 URL 包装）；失败时回退 `term = raw.toLowerCase()`，`normalized: false`，保持原字面搜索行为，不把无效输入变成“不筛选”。
- `normalized = term !== raw.toLowerCase()`：仅大小写变化或首尾空白不标记“已规范化”；协议、`www.`、路径、查询、片段、端口、尾点、包裹引号等结构变化才触发提示。
- 复用 `normalizeDomainName` 的既有边界：去掉一层包裹引号、协议/`//`、路径/查询/片段、端口、尾点、前导 `www.`（仅当剩余部分仍含点时），限制 253 字符且拒绝内部空白。普通关键词如 `baidu`、`例子`、`例子.测试` 保持原词；`www.com` 保持 `www.com`；`www.sub.example.com` 变为 `sub.example.com`。

| 用户输入 | 有效词 `term` | 显示规范化提示 | 说明 |
| --- | --- | --- | --- |
| `https://www.baidu.com/path?x=1#top` | `baidu.com` | 是 | 去掉协议、`www.` 与路径/查询/片段 |
| `HTTP://WWW.BAIDU.COM:443/` | `baidu.com` | 是 | 大小写、端口、斜杠与 `www.` 一并规范化 |
| `www.baidu.com.` | `baidu.com` | 是 | 去掉前导 `www.` 与尾点 |
| `Baidu.COM` | `baidu.com` | 否 | 仅大小写变化，匹配本就大小写不敏感 |
| `baidu` / `例子` | `baidu` / `例子` | 否 | 普通子串关键词保持原词 |
| `www.com` | `www.com` | 否 | 剩余部分不含点，不剥离 `www.` |
| `https://` / `two words` | 原词小写 | 否 | 规范化失败按原词字面匹配，结果为空但不扩大范围 |

## 分层机制

```mermaid
flowchart LR
  U[用户输入搜索词或条件值] --> R[URL 保留原始 q 与 condition]
  R --> API[列表 分面 统计 筛选导出 API]
  API --> S[服务端 domainWhere 与 domainConditionSql]
  S --> N[共享 normalizeDomainSearch]
  N --> Q[同时匹配 name 与 unicodeName]
  R --> W[前端共享解析]
  W --> V[仅看已选客户端过滤]
  W --> H[搜索 chip 条件行提示 空态说明]
```

```mermaid
sequenceDiagram
  actor U as 用户
  participant P as DomainsPage
  participant URL as URL 查询参数
  participant API as 列表/分面/统计/导出
  participant H as 共享函数
  U->>P: 输入 https://www.baidu.com
  P->>P: 防抖更新原始输入与 chips
  P->>URL: q 保留原始输入
  P->>H: normalizeDomainSearch
  H-->>P: term=baidu.com normalized=true
  P->>API: 携带原始 q 请求
  API->>H: 服务端同样解析 term
  H-->>API: baidu.com
  API-->>P: 返回匹配 name 或 unicodeName 的域名
  P-->>U: chip 显示 搜索 baidu.com 由原始链接规范化
```

### 服务端与客户端语义

- 顶层 `q`：解析 `term`；为空不加条件；否则对 `domains.name` 与 `domains.unicodeName` 做大小写不敏感的字面子串匹配。使用与条件筛选一致的 `lower`/`instr`（或等价转义后的 `LIKE`）实现，`%` 与 `_` 不作为通配符。列表/总数、`getDomainFacets`、`getStats`、`listAllDomainsForExport` 共用 `domainWhere`，因此一次修改覆盖全部消费方。
- 条件 `domain` 字段：对 `condition.value` 解析 `term` 后按原操作符与 `name`/`unicodeName` 匹配；服务端 `domainConditionSql` 与共享 `matchesDomainCondition` 都使用同一 helper。条件 raw 值不写回规范化结果，旧链接/手工构造 URL 仍可正常命中。
- 客户端仅看已选：`matchesDomainClientFilters` 对 `q` 使用同一有效词，并已通过 `matchesDomainConditionState` 覆盖规范化后的条件；与服务端保持字段间 AND、字段内 OR 与筛选组合一致。
- 作用域模型：搜索与条件只收窄可见列表、分面/统计与“导出筛选结果”，并参与“仅看已选”的可见集合；不改变已勾选集合，也不改变“导出已选”导出全部已勾选项的既有语义。搜索/条件变化后已勾选但不在结果内的项仍按批量条既有提示保留。
- 不新增 API 字段；`GET /domains`、`/domains/facets`、`/stats`、`/export` 继续接收原始 `q` 与 `condition`。OpenAPI 请求/响应结构不变。

### 清晰反馈与界面落点

- **桌面搜索框**：输入框保留原始输入，不边输入边改写；占位文案更新为“搜索域名、Unicode 名称或粘贴网址”。
- **生效 chips 行**：搜索 chip 显示有效词与来源，例如 `搜索：baidu.com（由 https://www.baidu.com 规范化）`；未发生结构变化时保持原 chip 文案。原始输入过长时在 chip 内截断并保留完整 `title`，避免 320px 窄屏溢出；移除按钮行为不变。
- **窄屏搜索弹窗**：现有提示更新为“输入域名、Unicode 名称或粘贴网址，结果会随输入即时更新并保留为搜索条件。”；输入发生规范化时在输入框下方实时显示 `将按 baidu.com 搜索（原始输入：https://www.baidu.com）`，用 `role="status"` 供读屏获取；未规范化或规范化失败不显示该行。
- **空态**：已应用搜索且无结果时，说明中补充“已按 baidu.com 搜索（原始输入：https://www.baidu.com）”；若同时显示本地未收录注册局参考，继续使用现有候选与说明。
- **条件筛选面板**：`FilterConditionsPanel` 增加可选的行内值提示回调；域名页对 `field === "domain"` 且发生结构变化的值显示 `将按 baidu.com 匹配（原值：https://www.baidu.com）`。提示只影响读屏/视觉说明，不改变行布局、操作符选项或校验；窄屏换行不溢出。
- **生效条件 chips**：`FilterConditionChips` 增加可选的条件摘要回调，域名页传入更新后的 `domainFilterConditionSummary`；发生结构变化时显示 `域名 包含 baidu.com（由 https://www.baidu.com 规范化）`，未变化时保持既有“域名 包含 Example”格式。编辑 chip 仍打开原始输入值，便于修改或清除。
- 所有提示使用现有文本/通知样式与 `--c-text-3` 等令牌，不引入新的一次性视觉体系；文本必须可换行或省略，不挤压工具栏操作按钮。

## 关键决策与替代方案

- **保留原始 URL，读取时规范化**：用户原始输入、分享链接、条件编辑与导出参数保持一致；旧链接也自动受益。相比提交前把 `q` 改写为 `baidu.com`，不会丢失用户输入或造成刷新/搜索框不一致。
- **不新增 API 响应字段**：共享包即可让前后端对同一输入得到相同有效词，避免契约变更和缓存/导出不一致；列表与导出只依赖查询参数。
- **顶层搜索与条件筛选共用规则**：用户明确选择同时覆盖两层；仅对 `domain` 字段规范化，避免误改注册商/账号/状态等枚举值和账号页筛选。
- **无效输入回退字面匹配**：`https://`、含空格输入仍按原词过滤并得到空结果，不静默去掉筛选或显示“已规范化”误导提示。
- **同时匹配 `name` 与 `unicodeName`**：与界面文案“搜索域名或 Unicode 名称”和既有条件筛选口径对齐，修复服务端顶层搜索仅匹配 `name` 的不一致；不额外做 Unicode→punycode 转换，数据已分别存储两种形式。
- **子串匹配保持 `contains` 语义**：规范化只改变搜索词，不改变“包含”语义；例如 `baidu.com` 仍匹配 `www.baidu.com` 与子域，界面提示明确显示实际词。

## 失败与回滚

- 规范化失败按原词匹配；查询失败沿用列表既有错误态与重试，不修改筛选条件与已选状态。
- 改动集中在共享纯函数、服务端 `domainWhere`/`domainConditionSql`、客户端过滤与提示；不写数据库、不迁移数据。回退相关文件即可恢复原始搜索语义，保留的 URL 无需清理。

## 验收条件

见 [SPEC-0054](../specs/0054-domain-search-normalization.md)：覆盖顶层搜索、条件筛选、列表/分面/统计/导出/仅看已选一致性、清晰提示与 URL 保留，以及表格/窄屏布局与交付门禁。
