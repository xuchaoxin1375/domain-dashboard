# 表格分页与底部批量条停靠设计

- 状态：Implemented（2026-12-23，按用户确认范围实现并完成自动化、隔离实例与实际入口验证）
- 日期：2026-12-23
- 关联：[前端表格设计与开发规范](frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[域名列表列头多选筛选设计](domain-column-filters.md)、[设计令牌与组件规则](../../DESIGN.md)、[重设计规格](console-redesign.md)、[表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md)

## 参考实现与复用清单

| 项 | 内容 |
| --- | --- |
| 参考实现 | [`DomainsPage.tsx`](../../apps/web/src/pages/DomainsPage.tsx) 与 [`AccountsPage.tsx`](../../apps/web/src/pages/AccountsPage.tsx) 的 `.table-card` / `.table-footer` 吸底表尾与 `.bulk-bar` 批量条；[`TableParts.tsx`](../../apps/web/src/components/table/TableParts.tsx) 的共享表格原语 |
| 复用原语 | `.data-table`、`.table-footer`、`.domains-table-footer`、`.accounts-table-footer`、`.bulk-bar`、`.bulk-count`/`.bulk-actions`、`.page-with-bulk`、`.pagination`/`.page-btn`/`.page-size`；各页面原有分页回调、URL 参数与每页条数选择器保持原样 |
| 新增共享层 | [`TablePagination.tsx`](../../apps/web/src/components/table/TablePagination.tsx) + [`pagination.ts`](../../apps/web/src/lib/pagination.ts) 统一分页组件与页码项算法；[`use-sticky-footer-height.ts`](../../apps/web/src/lib/use-sticky-footer-height.ts) 测量吸底表尾高度并写入 `--sticky-footer-height`；`.table-card .bulk-bar` 的卡内 sticky 停靠样式 |
| 与参考实现的差异 | 分页从固定 5 页窗口改为首尾页常驻 + 中间省略号 + 页码跳转输入；批量条从页面级 fixed 改为放入 `.table-card` 内、位于吸底表尾之前，随表格卡片滚动并在底部停在吸底表尾上方；30 天内仅靠页面级 fixed 会让短表重叠或滚动到底部时顺序翻转 |

## 目标与用户结果

- **分页**：所有分页表格统一显示首页与末页按钮，中间被跳过的页码区间使用省略号；当前页附近保留连续页码；提供“跳至 [页码] / 总页数 页 跳转”输入，可指定跳转到具体页面；非法输入不导航并恢复当前页，超出范围的数字夹取到首尾页；一页以内不显示跳页表单。
- **批量条停靠**：勾选行出现批量条时，吸底分页表尾保持在视口底部不被顶离；批量条停靠在分页工具底栏上方；在长表滚动、滚动到底部、短表（内容不足一屏）与窄屏卡片/表格视图中都不与表尾重叠；窄屏卡片视图中的批量条在表卡片内滚动时仍可见。
- **到期时间筛选**：移除域名表“到期”列头的漏斗入口、窄屏分组筛选中的“到期”分组及相关列头面板选项；保留到期列与表头排序，保留 URL/API 的 `expiry` 过滤（概览“查看即将到期”跳转 `/domains?expiry=30d` 仍生效），生效时仅显示可移除的“到期时间”chip，不再在无数据时展示空面板。

## 非目标

- 不改变服务端分页、排序、筛选、导出与 `GET /api/v1/domains/facets` 契约；不移除服务端/共享层 `expiry` 多值参数。
- 不改变列宽、列顺序拖动、行选择/跨页保留、批量动作权限与确认弹窗、右键菜单、详情抽屉、窄屏卡片字段或移动端断点。
- 不把批量条改成新的底部工具栏或追加更多批量操作；不改变无批量条页面（如账号配置弹窗、只读账单列表）的表格行为。

## 交互与实现规格

### 分页组件

- `buildPaginationItems(current, total)`：总数 ≤7 返回全部页码；总数 >7 时始终保留 `1` 与 `total`，当前页距边界 ≤3 时保留边缘 5 个连续页码，其余情况返回 `1 … 当前页−1 当前页 当前页+1 … total`；省略号为不可聚焦的 `aria-hidden` 文本，不替代任何单一页码。
- 统一结构：`上一页` + 页码/省略号 + `下一页` + `跳至 [input] / N 页 [跳转]`；当前页按钮 `aria-current="page"`，禁用态由 `disabled`（如账单弹窗加载中）统一控制。
- 跳转输入接受整数，回车或点击“跳转”提交；非数字/空输入恢复当前页，`<1` 夹取到 1，`>total` 夹取到 `total`；页码变化后输入框与当前页同步。
- 应用范围：域名表、账号表、名称服务器批次历史、批次详情逐域名结果、NS 候选域名、注册局查询历史、OpenProvider 账单弹窗；原 5 页窗口实现全部移除。

### 批量条停靠

- 域名页与账号页的批量条渲染在 `.table-card` 内部、分页表尾之前，带 `.bulk-bar` 共享样式；页面未渲染表格（加载/失败/空态）时仍在页面级渲染同一批量条作为固定回退。
- 批量条使用 `position: sticky; bottom: calc(var(--sticky-footer-height) + 12px)`，表尾继续 `position: sticky; bottom: 0`；`useStickyFooterHeight` 用 `ResizeObserver` + `resize` 测量 `position: sticky` 的表尾高度并写入页面根 `--sticky-footer-height`（非 sticky 窄屏表尾计 0）。
- 卡片/表格容器使用 `overflow: clip` 而非 `hidden`，避免产生额外滚动容器破坏 sticky；批量条自身的流内占位使其在页面底部归位时位于分页表尾上方、不遮挡最后一行；有卡内批量条时页面不再额外预留底部 fixed 留白。
- 表尾顶部可包含共享 `TableScrollbar` 横向滚动条行（域名/账号表；见 [表格吸底横向滚动条设计](table-sticky-horizontal-scrollbar.md)）；`useStickyFooterHeight` 测量整块表尾高度，滚动条行显隐时自动更新 `--sticky-footer-height`，批量条仍停靠在表尾上方 12px。
- 窄屏下批量条允许换行、宽度限制在卡片内（`calc(100% - 16px)`），不产生页面横向溢出；账号表与卡片视图均保持表尾与批量条不重叠。

### 到期时间筛选移除

- 移除 `DOMAIN_COLUMN_FILTERS` 中的 `expiry` 项、`getChipOrder` 中的 `expiry`、`DomainTable` 到期列的漏斗按钮与 `DomainFilterPanel` 的到期分组；`countSelectedColumnFilterValues` 不再统计 `expiry`（窄屏“筛选（N）”计数与分组面板一致）。
- 保留 `readDomainFilters` 的 `expiry` 解析与 `matchesDomainClientFilters` 的到期窗口语义（用于概览跳转与“仅看已选”）；`DomainsPage` 单独渲染“到期时间”chip（字段级汇总，可移除），`clearAllColumnFilters` 与按清单勾选继续清空 `expiry`；其他字段 facets 计数继续遵循 `expiry` 条件。

## 机制图

```mermaid
flowchart TB
  U["用户翻页 / 输入页码跳转"] --> P["TablePagination<br/>首尾页 + 中间省略号 + 跳至 N / 总页数"]
  P --> C{"输入是否合法整数"}
  C -->|否| R["恢复当前页输入，不导航"]
  C -->|是| K["夹取到 1..totalPages<br/>onPageChange 更新 URL / 状态"]
  K --> T["表格刷新，当前页 aria-current 同步"]

  S["勾选行"] --> B["批量条渲染在 .table-card 内<br/>位于 .table-footer 之前"]
  B --> H["useStickyFooterHeight 测量吸底表尾<br/>写入 --sticky-footer-height"]
  H --> D["批量条 sticky bottom = 表尾高度 + 12px<br/>表尾保持 sticky bottom = 0"]
  D --> V{"滚动位置"}
  V -->|表格中部| F["批量条悬浮于吸底表尾上方"]
  V -->|卡片/页面底部| N["批量条在流内归位到表尾上方<br/>不遮挡最后一行"]
```

## 关键决策与替代方案

- **统一分页组件而不是逐页改 5 页窗口**：7 处分页复制了相同窗口算法与按钮结构；抽成哑组件 + 纯函数后首尾页/省略号/跳转/夹取行为一致，且可用 Vitest 覆盖边界。
- **批量条放入表卡片内 sticky，而不是固定底部再按表尾高度上移**：固定定位在短表、滚到底部时容易与表尾重叠或顺序翻转，也无法自然让出最后一行空间；卡内 sticky 利用浏览器滚动语义同时解决悬浮、归位与窄屏可见性。
- **只移除到期筛选界面入口、保留 `expiry` 查询**：概览“查看即将到期”与旧链接依赖 `/domains?expiry=30d`；直接删除参数会破坏跳转与导出兼容，保留 URL/API 语义并用可移除 chip 表达已生效条件，同时避免空面板。
- **跳页输入采用“非法重置、越界夹取”**：不弹错或阻塞导航；空/非法回到当前页，数字超界落到首尾页，与现有 URL 夹取页码行为一致。

## 失败与回滚

- 分页组件只调用现有页面回调与 URL 更新；若异常可整文件回退到各页面原有窗口实现，无数据迁移或持久化状态变化。
- 批量条改为卡内 sticky 只影响 DOM 位置与共享 CSS；回退时恢复页面级 fixed 与旧 `.page-with-bulk` 留白即可。
- 到期筛选移除仅涉及前端筛选注册表/页面/测试；回退恢复 `DOMAIN_COLUMN_FILTERS` 的 `expiry` 项及 DomainFilterPanel 分组即可，后端与 schema 未改。

## 验证计划与结果

- `pnpm check` 通过（类型检查、Biome 0 error、shared 43、server 428+2 skipped、desktop 21、web 90、ops 30、windows 5、electron 6），`pnpm build` 通过（首屏 `370.15 kB` minified / `114.00 kB` gzip，预算 400/130）；`apps/web/test/pagination.test.ts` 覆盖 7 页阈值、首尾页、省略号边界、夹取；`domain-filters.test.ts` 覆盖移除 expiry 分组后计数与 URL 兼容。
- 隔离实例（独立数据目录、`127.0.0.1:8770`、免密，仅作测试且已停止）：33/33 项通过，覆盖域名表 32 页首尾页/省略号/跳转 15/越界 999 夹取末页/非法输入恢复当前页、到期漏斗移除与窄屏 4 组面板、`/domains?expiry=30d` chip 可移除；账号表 `pageSize=10` 5 页分页与短表/长表批量条停靠；域名 1280/390 与账号 1280/390 无横向溢出，滚动到底部与卡片视图批量条位于表尾上方且不重叠。
- 实际入口 `http://127.0.0.1:8765/` 保模式重启加载最新构建（`mode=lan`、`bindHost=0.0.0.0`、`port=8765`、`authMode=password`、`buildChanged=false`，隐藏窗口进程 `MainWindowHandle=0`）：登录态页面 `1142×954` 实测 4 个列筛选漏斗、无到期漏斗、分页 `1 2 3 4 5 … 32` 与跳转第 15 页显示 `1 … 14 15 16 … 32`、首页/末页可点；勾选后批量条位于表卡片内、吸底表尾保持 `bottom=954=视口高度`、批量条下缘 `893 ≤ 905` 无重叠；账号页与 `pageSize=10` 5 页分页、390 视口卡片筛选 4 组与批量条可见且 `docW=380≤390`；`/domains?expiry=30d` 显示可移除“到期时间：30 天内”chip，移除后 4 个漏斗恢复；页面会话控制台无错误（仅浏览器扩展 info），服务端日志无 error，原 `lan/password` 模式与端口保持不变。
- 证据目录（仓库外）：`C:/Users/Administrator/AppData/Local/Temp/opencode/dd-table-pagination-evidence/`（隔离脚本 `check_iso.py`、`results.json`、1280/390 截图及实际入口截图 `actual-8765-desktop-bulk.png`）。
