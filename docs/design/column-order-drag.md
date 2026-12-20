# 表格列顺序调整（表头拖动与显示选项）

- 状态：Accepted，2026-12-16 已实现并在实际入口走查
- 关联：[前端表格设计与开发规范](frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)
- 适用范围：域名表、账号表、WHOIS 批量查询结果表；三者共用 `table-prefs` 与 `DisplayPanel` 协议

## 背景与目标

- 账号表、域名表与 WHOIS 结果表原先只能在显示选项里通过上移/下移调整可选列顺序，必显列固定在前，且缺少表头直接拖动。
- 目标：所有数据列支持通过表头整格拖动调整顺序，同时保留显示选项“列顺序”页签作为键盘与读屏等价入口；顺序、列宽、显隐分开保存并按列 id 持久化。
- 目标：兼容已有 `localStorage` 偏好，迁移时不丢失用户已有的列宽、显隐与可选列顺序；隐藏列保留相对位置。

## 非目标

- 不调整选择列、操作列与填充列的顺序；它们始终位于数据列两侧。
- 不在触屏上启用表头拖动，避免与表格横向滚动争抢手势；触屏使用显示选项的“列顺序”页签。
- 不引入第三方拖拽库，不改变服务端接口、数据库或导出契约。

## 关键决策

### 偏好模型与旧偏好迁移

- `TablePrefsState` 从 `optionalOrder` 演进为 `columnOrder`（全部数据列 id），`columns` 只保存可选列显隐，`widths` 仍按列 id 保存。
- 读取旧偏好时，如存在 `optionalOrder`，按“必显列（配置顺序）+ 旧可选列顺序 + 缺失可选列（配置顺序）+ 其他新列”迁移；新格式直接校验并补齐缺失列，同时去重。
- 顺序、显隐、列宽独立重置与持久化；排序状态按列 key 保存，不随列移动改变；隐藏当前排序列时仍按既有规则恢复默认排序。
- 三张表沿用原有存储键：`domain-dashboard.table-prefs.v1`、`domain-dashboard.account-table-prefs.v1`、`domain-dashboard.whois-result-table.v1`。

### 表头拖动交互

- 共享 `apps/web/src/components/table/useColumnOrderDrag.ts`：表头整格按下后，横向移动超过 5px 才进入拖动；排序按钮的点击在拖动结束后被抑制一次，不触发排序。
- 命中区隔离：`.col-resizer` 只调整列宽，`.th-info` 只打开说明，链接与表单控件不启动拖动；表头文字设置 `user-select: none`，避免拖动时产生文本选择。
- 拖动过程：`pointer capture` + 窗口监听；接近 `.table-scroll` 左右 36px 时每次横向滚动 14px；根据指针所在表头位置计算 `before` / `after` 落点并显示插入线；无变化落点不应用。
- 取消与清理：`Escape`、`blur`、`pointercancel` 取消且不改变顺序；卸载时移除监听和 `body.col-reordering`；拖动结束仅关闭本次拖动状态。
- 触屏与无障碍：`pointerType === "touch"` 不启动表头拖动；显示选项的“列顺序”页签（每次打开默认落在“显示列”页签）列出全部数据列（隐藏列标注“（隐藏）”），提供上移/下移、固定底栏左侧的恢复默认列顺序（默认时禁用）与 `aria-live` 播报；移动后焦点留在被移动列的同一移动按钮，若该按钮因到达边界变为禁用则转到同列另一可用移动按钮；恢复默认列顺序使按钮禁用时焦点转到当前“列顺序”页签。
- 视觉状态复用共享 CSS：`th[data-column-dragging="true"]`、`th[data-column-drop="before"|"after"]`、`body.col-reordering`；不写一次性表格样式。
- 域名表窄屏卡片的展开字段遍历 `columnOrder`，顺序跟随可选数据列顺序；头部摘要与固定操作保持不变。

## 机制图

```mermaid
sequenceDiagram
  actor U as 用户
  participant H as 表头 th
  participant D as useColumnOrderDrag
  participant P as TablePrefs
  participant S as localStorage
  U->>H: 按下并横向移动 ≥5px
  H->>D: pointerdown / window pointermove
  D->>D: 添加 col-reordering，计算 before/after 落点
  U->>H: 松开
  D->>P: moveColumnTo(key, targetKey, edge)
  P->>P: 校验无变化，按列 id 更新 columnOrder
  P->>S: 持久化 columns / columnOrder / widths
  D->>D: 抑制一次误触 click，更新 aria-live 播报
  Note over D: Escape / blur / pointercancel 取消且不改顺序
```

```mermaid
flowchart LR
  A["旧偏好 optionalOrder"] --> B["必显列（配置顺序）"]
  A --> C["旧可选列顺序（去重）"]
  A --> D["缺失可选列（配置顺序）"]
  B --> E["columnOrder"]
  C --> E
  D --> E
  F["新偏好 columnOrder"] --> G["校验列 key 并去重"]
  G --> E
  E --> H["visibleColumns = columnOrder 过滤未隐藏可选列"]
```

## 失败与回退

- `localStorage` 损坏或 JSON 解析失败时回退默认偏好；未知列 key、重复 key 被过滤，缺失列按配置顺序补齐。
- 拖动过程中无变化落点不提交；取消、失焦或 pointer cancel 不修改顺序。拖动结束后一次 click 被抑制，后续排序点击仍正常。
- 触屏不支持表头拖动时，显示选项“列顺序”页签仍提供触屏可点的顺序调整与恢复默认入口。
- 回退代码时旧版本忽略 `columnOrder` 并使用默认可选列顺序；用户可重新在显示选项调整。

## 验收项

- `pnpm check` 与 `pnpm build` 通过（含首屏预算）。
- 域名、账号、WHOIS 三张表：表头整格拖动仅改变目标列顺序，列宽、显隐、排序状态与 URL 参数不被误改；宽度随列 key 移动；刷新后顺序保持。
- 旧 `optionalOrder` 偏好迁移后顺序、显隐、列宽保持；隐藏列参与 `columnOrder` 且重新显示不追加到末尾。
- 拖动不误触排序、列宽把手与状态说明按钮；`Escape` 取消不改变顺序；触屏 pointer 不启动拖动；拖动结束抑制一次 click。
- 显示选项“列顺序”页签列出全部数据列并标注隐藏列；操作说明信息卡以分点列明拖动表头、固定/隐藏列与恢复范围；上移/下移、固定底栏左侧的恢复默认列顺序（默认禁用）、焦点保持与 `aria-live` 播报正常。
- 域名窄屏卡片可见数据字段顺序跟随 `columnOrder`；页面无横向溢出；浏览器控制台与服务端日志无异常。

## 实际走查（2026-12-16）

- 自动化：`pnpm check` 通过（shared 22、server 207、ops 16、windows 5 项测试；Biome 仅存量警告）；`pnpm build` 通过且首屏预算检查通过（入口 351.77 kB minified / 108.94 kB gzip）；服务端实际入口 `http://127.0.0.1:8765/` 运行最新构建（`--lan` 密码模式）。
- 域名表（1280 视口）：旧 `optionalOrder` 偏好首次加载迁移为 `columnOrder`，原有列宽/显隐/顺序保留；拖动「到期」到「域名」前，表头顺序变为 `expiry, domain, status...`，宽度仍随列 key 为 121 / 244，URL 未增加排序参数；隐藏「锁定」时拖拽跨列后重新显示，仍保留原相对位置；刷新后顺序与列宽保持；显示选项恢复默认列顺序按钮在默认时禁用、点击后恢复并播报；列宽分隔线拖动 +28px 只改 `domain` 宽度、不改变顺序；点击排序、状态说明按钮均未误触拖动；`Escape` 取消与触屏 pointer 不启动拖动通过脚本事件验证；窄屏 768 卡片展开字段顺序跟随可选列顺序（「最后同步」移到最前后排在最前）；页面无横向溢出。
- 账号表（1280 视口）：拖动「模式」到「注册商」前，顺序变为 `account, mode, provider...`，宽度 200 / 140 / 178 / 120 / 119 / 204 / 108 随列 key 保持，URL 与 `aria-sort` 默认排序（注册商升序）未改变；显示选项恢复默认列顺序通过。
- WHOIS 结果表（1280 视口）：批量查询 `example.com` 后拖动「状态」到「域名」前，顺序变为 `status, domain, registrar...`，宽度 104 / 220 / 200 保持不变，无文本选择与误触排序；显示选项列出 16 列并标注「WHOIS 服务器（隐藏）」，恢复默认列顺序通过。
- 浏览器控制台错误 0；服务端日志无 5xx/错误级别，只有重启前后旧构建静态 chunk 与 `favicon.ico` 的 3 条 404。
- 未执行/不适用：本轮未对域名表 390/320 视口做逐项窄屏全状态验收（768 卡片已验）；真实触屏硬件未实测，使用合成 touch pointer 事件验证不启动；生产数据写入不适用（纯前端偏好与交互改动）。
