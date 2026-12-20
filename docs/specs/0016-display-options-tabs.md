## SPEC-0016：显示选项页签分组

- 状态：Implemented（2026-12-20 三轮迭代已实现并在实际入口验证；第一轮三页签分组，第二轮“操作说明”分点信息卡与按钮范围提示，第三轮将列顺序/列宽恢复按钮移入固定底栏并将面板改为锚定“显示选项”触发按钮的带箭头气泡；2026-12-20 第五轮修订：共享气泡支持点击外部/Esc 关闭并避让推开式抽屉，旧关闭行为描述由 [SPEC-0017](0017-anchored-popover-panels.md) 第五轮修订取代；AC-01–AC-08、AC-10 通过，AC-09 本次改动范围无回归；域名表既有 OpenProvider 徽标越界与最小宽度表头截断属改动前基线，见 E4，不在本规格非目标内修复，待用户决定是否另行处理）
- 日期：2026-12-20
- 关联：[设计说明](../design/display-options-tabs.md)、[表格列顺序调整](../design/column-order-drag.md)、[前端表格设计与开发规范](../design/frontend-table-design.md)、[设计令牌与组件规则](../../DESIGN.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)

### 目标与用户结果

- 目标：把三张主表共用的 `DisplayPanel` 从单列长弹层重组为“显示列 / 列顺序 / 列宽”三页签；默认展示显示列，列顺序与列宽各自独立，保留现有能力、即时生效与持久化，不加入自适应列宽；列顺序/列宽的操作说明改为清晰易读的分点信息卡，并补充按钮作用范围提示；页签专属恢复按钮集中到固定底栏，面板改为锚定“显示选项”触发按钮的带箭头气泡。
- 用户/角色：使用域名表、账号表与 WHOIS 查询结果表的本地单用户管理员，在需要隐藏字段、调整列顺序或恢复列宽时打开“显示选项”。
- 成功结果：
  - 打开“显示选项”默认进入“显示列”，基础显隐操作一次可见，不再同时呈现列顺序、列宽与多段说明。
  - 切换页签不改变偏好、表格状态或页面其他状态；列顺序与列宽各有独立内容与恢复入口；“恢复全部默认”仍在固定页脚。
  - 面板标题、页签与页脚固定，只有当前页签内容区域承担纵向滚动，顺序列表不再嵌套滚动；桌面与窄屏均不导致页面横向溢出。
  - 页签支持标准键盘操作与读屏语义；列顺序移动与各恢复动作有 `aria-live` 播报；通过“完成”关闭后焦点回到触发按钮。
  - 列顺序/列宽的操作说明以带信息图标、标题和分点的“操作说明”信息卡呈现，操作/固定/恢复范围有加粗标签，键盘快捷键使用键帽样式；重复的“列顺序/列宽”区内标题移除；恢复类按钮补充作用范围 `title`。
  - 列顺序/列宽页签的专属恢复按钮固定在底栏左侧，全局“恢复全部默认”与“完成”固定在底栏右侧；内容区滚动时底栏按钮始终可见。
  - 面板作为气泡从“显示选项”按钮下方弹出（空间不足且上方更大时翻到上方），箭头水平指向触发按钮，水平方向限制在视口与推开式抽屉左侧主内容区内；保持非模态，点击外部/Esc 关闭与抽屉避让见 [SPEC-0017](0017-anchored-popover-panels.md) 第五轮修订。

### 范围

- 包含：
  - [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)：三页签结构、默认页签、各页签内容重组、页签键盘与 ARIA 接线、固定页脚、关闭回焦、恢复动作播报；列顺序/列宽操作说明信息卡、分点标签、键帽快捷键、去重区内标题、按钮 `title` 范围提示；新增可选 `anchorRef` 用于以“显示选项”触发按钮为锚点计算气泡位置/箭头，页签专属恢复按钮移入固定底栏左侧，其余 props `prefs`、`columns`、`optionalColumns`、`icon?`、`onClose` 保持。
  - [styles.css](../../apps/web/src/styles.css)：共享 `.display-panel` 改为固定头尾/底栏与单一内容滚动，通过共享 `.popover-panel`/`.popover-arrow`/`.popover-body`（`AnchoredPopover`/`useAnchoredPopover`）与 `.display-footer`/`.display-footer-end` 底栏按钮组样式，面板 `overflow: visible` 仅用于箭头溢出、自身不滚动；扩展共享页签样式、`.display-guide` 信息卡/分点/标签与 `.display-key`/`.display-shortcut` 键帽样式，移除面板内顺序列表的嵌套滚动与旧 `.display-action-row`；不修改 `.data-table` 与共享列宽/列顺序原语样式。
  - 复用 [table-prefs.ts](../../apps/web/src/lib/table-prefs.ts) 的偏好控制器与既有存储键：显示列、列顺序、列宽仍即时生效并持久化。
  - 三个调用页面 [DomainsPage.tsx](../../apps/web/src/pages/DomainsPage.tsx)、[AccountsPage.tsx](../../apps/web/src/pages/AccountsPage.tsx)、[WhoisToolPage.tsx](../../apps/web/src/pages/WhoisToolPage.tsx) 给“显示选项”触发按钮接上 `ref` 与 `aria-haspopup="dialog"` 并传入 `DisplayPanel` 的 `anchorRef`；页面业务逻辑、工具栏排列与显示选项能力经共享组件生效。
  - 受影响规范与说明同步：[DESIGN.md](../../DESIGN.md)、[frontend-table-design.md](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[column-order-drag.md](../design/column-order-drag.md)，以及 [README.md](../../README.md) 文档索引与 [规格清单](README.md) 登记。
- 不包含：
  - 自适应列宽或任何自动计算列宽模式；逐列宽度数值输入、±8 按钮、密度切换或表头分隔模式切换。
  - 表格协议、`ResizableColgroup` / `ColumnResizer`、填充列、表头拖动列顺序、列配置、单元格模板、表头排序或选择/批量行为改动。
  - 偏好存储键、数据结构、旧偏好迁移、持久化时机或跨设备同步改动。
  - 页面工具栏、搜索、筛选、按清单勾选、添加账号/新建查询/手动新增行、筛选面板与筛选 chips 改动。
  - 模态弹窗/抽屉替换、焦点陷阱或新的遮罩机制；点击外部/Esc 关闭与推开式抽屉避让由共享气泡外壳统一实现，见 [SPEC-0017](0017-anchored-popover-panels.md)。
  - 服务端、共享 schema、API、数据库、导出与认证行为。
- 支持范围：沿用现有 Windows/Linux/macOS Web 与 Electron 共享前端、现有浏览器与认证/局域网模式；覆盖当前三张表的全部数据列规模(域名表 11 列/可选 6、账号表 7 列/可选 3、WHOIS 结果表 16 列/可选 10)，列数变化时按配置自适应列表长度。

### 约束与正确结果依据

- 状态与数据不变量：
  - 页签固定为“显示列”“列顺序”“列宽”三项；每次打开组件默认激活“显示列”；在同一打开会话内切换页签仅切换视图，不修改偏好；重新打开回到“显示列”，已保存偏好继续生效。
  - “显示列”继续只读展示 `required` 列，并只对 `optionalColumns` 提供原生复选框；列表顺序沿用 `optionalColumns` 配置顺序；显隐调用 `prefs.setVisible`，固定列不可隐藏。
  - “列顺序”继续列出全部 `prefs.prefs.columnOrder` 数据列(含必显列)；非必显且已隐藏的列带“（隐藏）”标注；上移/下移调用 `prefs.moveColumn(key, -1 | 1)`，边界按钮禁用，移动后焦点保持在同一行的同一按钮；隐藏列保留相对位置。
  - “恢复默认列顺序”与“恢复默认列宽”位于固定底栏左侧并分别调用 `prefs.resetOrder()`/`prefs.resetWidths()`，在默认态时禁用；触发后按钮变为禁用时焦点转到当前激活页签；底栏右侧“恢复全部默认”调用 `prefs.reset()` 且始终可用；恢复后禁用态、表格与内容同步更新。
  - 列宽页签内容区只保留调整方式说明，不包含恢复按钮或输入控件；恢复默认列宽仅在底栏提供；既有表头拖动、双击、方向键 8px、Shift 32px、Home/End、Enter 恢复与 Esc 取消行为保持不变。
  - 偏好存储键保持 `domain-dashboard.table-prefs.v1`、`domain-dashboard.account-table-prefs.v1`、`domain-dashboard.whois-result-table.v1`；旧 `optionalOrder` 迁移与损坏回退保持现状。
  - 面板头、页签、底栏固定；仅当前页签内容区纵向滚动；顺序列表不设置内部限高滚动；未激活页签内容不可见且不可聚焦；底栏折行时按钮不越出面板且不产生页面横向溢出。
  - 非模态气泡以“显示选项”触发按钮为锚点：桌面宽度 360px，左缘优先对齐按钮左缘并限制在视口左侧至少 12px 至推开式抽屉左缘之间内；`<=640px` 宽度为工具栏卡片宽减 16px、相对卡片左右各 8px；位于按钮下方间隔 12px，下方可用高度 <300px 且上方更大时翻到按钮上方；箭头指向触发按钮中心并限制在气泡左右 18px 内；最大高度受锚点上下视口空间约束，页面不出现横向溢出；完成、再次点击、点击外部或按 Esc 均关闭并保留即时偏好，Esc/完成回焦，点外不抢焦点（第五轮修订，详见 SPEC-0017）。
- 错误与恢复：
  - `localStorage` 异常沿用现有忽略策略；损坏偏好回退默认；列配置中缺失的 key 继续跳过渲染，不产生空行或异常。
  - 组件或样式回退可直接恢复原平铺面板，存储格式未变；旧版本仍能读取现有偏好。
  - 页签切换与恢复动作均无网络请求，无部分失败状态；恢复默认仅影响当前表的显示偏好，且可再次手动调整。
  - 说明与按钮提示：
    - 列顺序与列宽使用 `.display-guide` 信息卡（14px `info` 图标 + “操作说明”标题 + 3 条分点，12px/1.6）；列顺序覆盖拖动表头/固定与隐藏/恢复范围；列宽覆盖鼠标/键盘/恢复范围；恢复按钮均已移至固定底栏左侧，说明卡位于页签内容区；快捷键用 `.display-key` 键帽与 `.display-shortcut` 不拆行组合。
    - 移除“列顺序”“列宽”页签内与页签同名的 `.display-section-label`；仅“显示列”保留“可见列”分组标题。
    - 上移/下移按钮 `title` 与 `aria-label` 同步；底栏恢复默认列顺序/列宽 `title` 说明仅恢复当前项；底栏恢复全部默认 `title` 说明恢复显示列、列顺序与列宽；说明卡为静态内容，不新增 Tab 停靠点或改变原有焦点/播报/持久化行为。
- 质量目标：
  - 默认页签不渲染/不显示列顺序与列宽内容；WHOIS 16 列顺序列表由内容区单一滚动承载，不出现嵌套滚动。
  - 键盘完成全部页签切换、显隐、顺序调整与恢复动作，焦点可见且不被遮挡；面板不成为键盘陷阱。
  - 不引入新依赖，首屏构建预算保持通过。
- 正确结果依据：
  - 用户 2026-12-20 对表组件设计的反馈：参照 Cloudflare 表头上方操作，指出当前“显示选项”把过多内容塞在同一弹窗导致过长，建议按页签分组(显示列为基础需求，列顺序单独或放入页签，列宽调整单独拎出)。
  - 用户 2026-12-20 交互式确认：结构采用“页签分组”；列宽本轮“只分组现有能力”，不做自适应列宽；下一步先出设计说明与规格。
  - 用户 2026-12-20 第二轮反馈：描述文字排版和样式过于平淡，要求设计得更易读、清晰（如分点），按钮或功能文案可补充并放入 information，重复内容可合并；据此设计“操作说明”信息卡、键帽快捷键与恢复范围 tooltip，并移除重复的页签同名区内标题。
  - 用户 2026-12-20 第三轮反馈：保留三段式，页签内的常用恢复按钮拎出到底部方便点击（列宽页签类似）；参考 Cloudflare 将弹出控制窗口改为在“显示选项”按钮旁弹出的气泡窗口。用户交互式确认底栏采用“单行固定底栏(左侧当前页签恢复 + 右侧恢复全部默认/完成)”并保持现有完成/再次点击关闭方式。
  - 现有 [DESIGN.md](../../DESIGN.md) 表格/弹窗/无障碍规则、[frontend-table-design.md](../design/frontend-table-design.md) 强制复用与交付验收、[column-order-drag.md](../design/column-order-drag.md) 的顺序交互与持久化契约，以及 [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx) / [table-prefs.ts](../../apps/web/src/lib/table-prefs.ts) 的既有行为基线。

### 验收条件

- AC-01 [MUST]：Given 域名表、账号表或 WHOIS 结果表已加载，When 点击“显示选项”，Then 面板以带箭头气泡锚定在触发按钮（`aria-haspopup="dialog"`、`aria-expanded="true"`）旁并显示标题“显示选项”与“显示列 / 列顺序 / 列宽”三个页签，“显示列”默认激活且对应面板显示必显列只读行与可选列复选框；列顺序列表与列宽说明不可见且不进入 Tab 顺序；底栏右侧仅有“恢复全部默认/完成”且均可用；默认视图不出现嵌套滚动。
- AC-02 [MUST]：Given 显示选项面板已打开，When 点击或键盘切换页签，Then 只有目标页签内容可见，`aria-selected`、`aria-controls`、`role="tabpanel"` 与 `aria-labelledby` 一致；切换不修改偏好、表格列、排序、筛选、选择或 `localStorage`；底栏左侧恢复按钮随页签切换；关闭后重新打开回到“显示列”，此前偏好继续生效。
- AC-03 [MUST]：Given 位于“显示列”页签，When 取消勾选或重新勾选任一可选列，Then 表格列与顺序页签中的隐藏标注立即更新，无需点击应用；固定列不可取消且保持显示；刷新页面后显隐从原存储键恢复；可选列列表顺序与配置一致。
- AC-04 [MUST]：Given 已有自定义列顺序或隐藏列，When 进入“列顺序”页签并使用上移/下移与底栏“恢复默认列顺序”，Then 列表按当前 `columnOrder` 列出全部数据列并标注隐藏列；“恢复默认列顺序”仅出现在固定底栏左侧且默认禁用，页签内容区无恢复按钮；边界按钮禁用；每次移动只改变目标列顺序，不改变显隐、列宽、排序或筛选，移动后焦点留在被移动列的同一移动按钮，若该按钮因到达边界变为禁用则焦点转到同列另一可用移动按钮；`aria-live` 播报列名、目标位置与总列数；点击底栏恢复按钮后恢复默认并播报且焦点转到当前“列顺序”页签；刷新后顺序保持，宽屏表头整格拖动与隐藏列相对位置仍符合 [column-order-drag.md](../design/column-order-drag.md)；页签内无重复“列顺序”标题，操作说明信息卡分点覆盖拖动表头、固定/隐藏与恢复范围，上移/下移按钮带同步 `title`。
- AC-05 [MUST]：Given 位于“列宽”页签，When 查看内容并操作恢复与表头列宽，Then 内容区只显示列宽操作说明信息卡（分点呈现鼠标、键盘键帽与恢复范围，不重复“列宽”标题、无输入/按钮控件）；“恢复默认列宽”位于固定底栏左侧且全部列宽为默认时禁用，否则点击后只恢复列宽并播报且焦点转到当前“列宽”页签；既有表头拖动、双击恢复单列、方向键 8px、Shift 32px、Home/End、Enter 恢复、Esc 取消与刷新持久化保持有效；面板中不存在自适应列宽、逐列数值输入、±8、密度或表头分隔模式控件。
- AC-06 [MUST]：Given 显隐、顺序或列宽任一处于非默认状态，When 点击固定底栏右侧“恢复全部默认”，Then 显示列、列顺序与列宽全部恢复默认，表格立即反映；底栏左侧当前恢复按钮变为禁用；“恢复全部默认”与“完成”保持可用；面板保持打开且当前页签不变；`aria-live` 播报恢复结果。When 点击“完成”，Then 面板关闭，触发按钮 `aria-expanded` 为 `false`，焦点回到打开该面板的“显示选项”触发按钮；再次点击触发按钮打开时默认页签为“显示列”。点击面板外部或按 Esc 关闭面板并保留已即时生效的偏好；点外不抢焦点，Esc 回焦触发按钮；推开式抽屉打开时气泡避让到抽屉左侧主内容区（第五轮修订，详见 SPEC-0017）。
- AC-07 [MUST]：Given 在 1440/1280 及更宽桌面视口、390/320 窄视口以及下方空间不足的短视口中打开显示选项并切换三个页签，When 检查气泡几何、箭头与滚动，Then 桌面气泡宽 360px、左缘优先对齐触发按钮左缘并夹取在视口左右 12px 内，`<=640px` 气泡相对工具栏卡片左右各留 8px；气泡位于触发按钮下方间隔 12px，下方可用高度不足且上方更大时翻到触发按钮上方间隔 12px；箭头（12×12px 旋转方形）可见且水平对齐触发按钮中心、位于气泡上/下沿之外；气泡整体（含箭头）不超出视口；标题、页签与底栏固定，仅当前页签内容区可纵向滚动，面板自身不滚动；顺序列表自身不出现滚动条；默认“显示列”视图不包含顺序/列宽内容的高度；操作说明信息卡位于当前内容区内、各分项与键帽不横向溢出；底栏为单行且宽度不足时允许折行，全部按钮保持在底栏/面板内；页面无横向溢出，内容区可滚动到全部控件。
- AC-08 [MUST]：Given 键盘用户打开显示选项，When 在页签、内容与底栏间操作，Then 页签条为单一 Tab 停靠点且 roving `tabIndex` 正确；左右方向键循环切换并激活上一/下一项，Home/End 激活首项/末项，焦点保持在页签；Tab 从激活页签进入当前面板内容与底栏按钮，未激活页签/面板不可聚焦；所有按钮、复选框有可访问名称，焦点环可见；`aria-live="polite"` 区域跨页签保持并播报顺序移动与恢复动作；页签与内容具备 `tablist`/`tab`/`tabpanel` 角色关联；恢复按钮禁用时焦点按契约转到当前激活页签。
- AC-09 [MUST]：Given 实现完成，When 运行 `pnpm check`、`pnpm build` 并在实际入口 [http://127.0.0.1:8765/](http://127.0.0.1:8765/) 加载最新构建，Then 类型检查、lint、既有测试、构建与首屏预算检查通过；在三张表实际打开并完成默认页签、切换、显隐、顺序调整/底栏恢复、列宽恢复、全局恢复、关闭回焦、刷新持久化与键盘走查；气泡锚定/箭头/翻转/水平夹取/窄屏折行按 AC-07 走查；三张表既有表格协议量测(表头渲染宽度与默认/持久化值误差 ≤1px、表头文案与列宽把手重叠为 0、单元格子元素不越界、粘性列背景不透明)保持通过；浏览器控制台无错误、服务端日志无新增异常；未执行项如实记录。
- AC-10 [MUST]：Given 交付前核对，When 查看仓库文档，Then [DESIGN.md](../../DESIGN.md) 的 Display 规则、[frontend-table-design.md](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[column-order-drag.md](../design/column-order-drag.md)、[whois-lookup.md](../design/whois-lookup.md) 与 [README.md](../../README.md) 中与显示选项页签、底栏、气泡锚定、滚动与恢复行为相关的说明已同步；[规格清单](README.md) 已登记本设计/规格；本规格 RTM 与验证证据已回写且状态与实际一致，未把未实现的自适应列宽写成已交付。

### 风险与恢复边界

- 影响面：共享组件 [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、共享样式 [styles.css](../../apps/web/src/styles.css) 的显示选项/页签/气泡/底栏部分，以及三张主表页面对“显示选项”触发按钮的 `ref`/`aria-haspopup` 接线；文档同步。无服务端、共享 schema、API、数据库、权限、导出或依赖影响。
- 风险等级：L2(T2，单共享组件交互与表现重构，跨三个页面但无数据或接口契约变化；页签键盘焦点、滚动归属与偏好持久化需要浏览器验证)。
- 恢复边界：无数据迁移与不可逆操作；回退组件与样式即可恢复原平铺弹层；存储键与偏好格式不变，回退后既有偏好仍可读取；列宽与列顺序可随时恢复默认或手动重调。

### 设计说明

见 [表格显示选项页签分组设计](../design/display-options-tabs.md)，包含背景与现状核对、目标/非目标、页签信息架构、气泡锚定/箭头/底栏布局与唯一滚动归属、交互状态契约、ARIA 与键盘规则、机制图、关键决策与替代方案、复用清单、失败/回滚与验证计划。

### 任务

- T-01：实现共享显示选项面板的三页签外壳、默认显示列与基础布局/无障碍
  - AC：AC-01、AC-02、AC-03、AC-06、AC-07、AC-08
  - 依赖：无
  - 范围：[DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、[styles.css](../../apps/web/src/styles.css) 的显示选项/页签部分；不改调用页面 props、表格样式与偏好控制器
  - 完成：面板含固定标题/页签/页脚与唯一内容滚动区；“显示列”为默认页签并即时生效持久化；页签 ARIA/roving tabindex/方向键/Home/End；页脚恢复全部默认与完成关闭回焦；默认视图无列表嵌套滚动
  - 验证：`pnpm check`；实际入口三张表 1280 与窄屏走查默认页签、切换、显隐持久化、关闭回焦与键盘；DOM 量测面板几何与滚动容器
  - 证据：E1、E2、E3、E4
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-02：迁移列顺序与列宽页签内容并验证恢复动作与表格回归
  - AC：AC-04、AC-05、AC-06、AC-09
  - 依赖：T-01
  - 范围：[DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、[styles.css](../../apps/web/src/styles.css)；复用 `prefs.moveColumn/resetOrder/resetWidths/reset` 与现有 `.order-*`/`.display-*` 原语，不修改 [table-prefs.ts](../../apps/web/src/lib/table-prefs.ts) 与表格列宽/拖动原语
  - 完成：列顺序页签保留隐藏标注、上移/下移、边界禁用、焦点保持、恢复默认与播报；列宽页签保留恢复默认与禁用态；面板不出现自适应/数值/±8/密度控件；恢复全部默认同步刷新禁用态并播报；列顺序/列宽说明改为分点信息卡与键帽样式，移除重复区内标题，按钮补充范围 `title`；表头列宽/顺序拖动回归通过
  - 验证：实际入口三张表操作列顺序(11/7/16 列)与隐藏列、恢复默认、列宽恢复、全局恢复、刷新持久化；键盘与 `aria-live`；表格协议量测回归
  - 证据：E1、E2、E3、E4
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-03：同步文档、执行全量门禁并记录实际入口验收证据
  - AC：AC-09、AC-10
  - 依赖：T-01、T-02
  - 范围：[DESIGN.md](../../DESIGN.md)、[frontend-table-design.md](../design/frontend-table-design.md)、[可复用表格组件](../../apps/web/src/components/table/README.md)、[column-order-drag.md](../design/column-order-drag.md)、[whois-lookup.md](../design/whois-lookup.md)(如需)、[README.md](../../README.md)、[规格清单](README.md) 与本规格/设计说明
  - 完成：文档与实际页签行为一致（含操作说明信息卡、键帽快捷键、去除重复区内标题与按钮范围 `title`）；`pnpm check`、`pnpm build` 与实际入口走查证据齐全并回写 RTM/证据；规格状态更新准确，未执行项如实记录
  - 验证：`pnpm check`、`pnpm build`、实际入口 [http://127.0.0.1:8765/](http://127.0.0.1:8765/) 三张表走查、截图与量测、控制台与服务端日志检查
  - 证据：E1、E2、E3、E4、E5
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无
- T-04：按第三轮反馈改造触发按钮锚定气泡与固定底栏恢复动作
  - AC：AC-01、AC-04、AC-05、AC-06、AC-07、AC-08、AC-09、AC-10
  - 依赖：T-01、T-02、T-03
  - 范围：[DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、[styles.css](../../apps/web/src/styles.css) 的显示选项部分、三张主表页面的触发按钮 `ref`/`aria-haspopup` 接线；文档同步
  - 完成：`DisplayPanel` 新增可选 `anchorRef` 并渲染指向箭头（后抽取为共享 `.popover-arrow`/`AnchoredPopover`）；气泡桌面 360px/窄屏相对卡片 8px、下方/上方翻转、水平夹取、箭头对齐触发按钮；列顺序/列宽专属恢复按钮移至固定底栏左侧，底栏右侧保留恢复全部默认/完成；320px 底栏可折行且按钮在面板内；第三轮保留非模态完成/再次点击关闭，第五轮由共享外壳扩展为点外/Esc 也关闭；说明卡文案与 `title` 同步；三张表触发按钮获得 `anchorRef` 与 `aria-haspopup="dialog"`
  - 验证：`pnpm check`；`pnpm build`；实际入口三张表 1440/1280/1700/390/320 与短视口走查气泡锚定/箭头/翻转/折行、底栏按钮位置与禁用/焦点、显隐/顺序/列宽/全局恢复与持久化、键盘/播报/关闭回焦、点外/Esc 不关闭（第三轮）；第五轮改为点外/Esc 关闭与推开式抽屉避让，见 SPEC-0017；表格协议量测回归；控制台与服务端日志检查
  - 证据：E1、E2、E3、E4、E5
  - 状态：VERIFIED
  - 下一步：无
  - 阻塞：无

### RTM

| AC | 正确结果依据 | 实现位置 | 验证方式 | 证据 | 状态 |
| --- | --- | --- | --- | --- | --- |
| AC-01 | 用户反馈与确认的页签分组；设计说明页签信息架构 | [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、[styles.css](../../apps/web/src/styles.css)、三张主表页面触发按钮 | manual/量测 | E3(三表默认显示列、三页签/ARIA 关联、固定列只读与可选列复选框、底栏仅恢复全部默认/完成可用、触发按钮 aria-haspopup/expanded 与气泡锚定箭头)、E4(默认“显示列”面板高度不含顺序/列宽内容) | PASS |
| AC-02 | 设计说明交互契约；现有即时生效/持久化基线 | [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx) | manual | E3(点击与方向键/Home/End 切换、状态隔离存储/表头/宽度/选择不变、刷新重开默认显示列) | PASS |
| AC-03 | `TablePrefsController.setVisible` 与现有可选列配置/存储键 | [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、[table-prefs.ts](../../apps/web/src/lib/table-prefs.ts)(只读复用) | manual | E3(域名隐私/自动续费、WHOIS 服务器/注册局即时显隐、顺序页签隐藏标注、仅写入 columns、刷新持久化、默认态恢复) | PASS |
| AC-04 | [column-order-drag.md](../design/column-order-drag.md) 顺序契约；现有 `moveColumn`/`resetOrder` | [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、[styles.css](../../apps/web/src/styles.css) | manual/量测 | E3(账号/域名/WHOIS 顺序列表、隐藏列相对位置、边界禁用、移动焦点保持与边界切换、aria-live、底栏左侧恢复默认列顺序禁用/可用/播报/焦点转到页签、内容区无恢复按钮、320px 底栏折行可操作、刷新保持、表头整格拖动回归；操作说明信息卡 3 条分点覆盖拖动/固定隐藏/恢复范围与底栏范围文案、无重复“列顺序”标题、移动与恢复按钮 title) | PASS |
| AC-05 | 设计说明非目标；现有列宽交互与 `resetWidths` | [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、[styles.css](../../apps/web/src/styles.css) | manual/量测 | E3(列宽页签内容区仅有操作说明信息卡、无输入/按钮控件，3 条分点覆盖鼠标/键盘/恢复范围与底栏范围文案、9 个键帽且不溢出、无重复“列宽”标题；底栏左侧恢复默认列宽默认禁用、编辑后可用、点击后禁用并播报且焦点转页签，320px 可操作；方向键+8/Shift+32/Home/End/Enter/双击/拖动/Esc/刷新、仅列宽变化、无自适应/数值/±8/密度/分隔模式) | PASS |
| AC-06 | 设计说明全局恢复与关闭回焦；[DESIGN.md](../../DESIGN.md) 浮层回焦规则 | [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx) | manual | E3(三表固定底栏右侧恢复全部默认保持当前页签并播报、底栏左侧恢复按钮禁用态与表格同步、恢复全部默认按钮 title 说明范围、完成关闭 aria-expanded=false 与焦点回触发按钮、再次点击触发按钮关闭、重开默认显示列、点外部与 Esc 不关闭) | PASS |
| AC-07 | 设计说明布局与滚动；[DESIGN.md](../../DESIGN.md) 响应式与弹层宽度规则 | [styles.css](../../apps/web/src/styles.css)、[DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、三张主表页面触发按钮 | manual/量测 | E3/E4(3 表×5 视口气泡锚定触发按钮、桌面 360px 水平夹取、390/320 相对工具栏卡片 8px、下方/上方间隔 12px、箭头对齐触发按钮并位于面板沿外、整块含箭头在视口内；短视口翻转上方通过；320px 底栏折行且按钮在页脚/面板内；固定头尾单滚动、顺序列表无嵌套滚动、信息卡/键帽无溢出、默认页签不含顺序/列宽内容、页面无横向溢出、点外/Esc 不关闭、resize 适配、截图已查看) | PASS |
| AC-08 | 设计说明页签无障碍；现有 [WhoisToolPage.tsx](../../apps/web/src/pages/WhoisToolPage.tsx) 页签模式与 [DESIGN.md](../../DESIGN.md) 无障碍规则 | [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx) | manual | E3(roving tabIndex、方向/Home/End、Tab 进入当前内容与跳过隐藏面板、tablist/tab/tabpanel 关联与可访问名、aria-live 跨页签保留与播报、恢复后焦点不丢失) | PASS |
| AC-09 | [AGENTS.md](../../AGENTS.md) 表格交付验收；[frontend-table-design.md](../design/frontend-table-design.md) 交付验收；现有门禁命令 | [DisplayPanel.tsx](../../apps/web/src/components/DisplayPanel.tsx)、[styles.css](../../apps/web/src/styles.css)、三张表页面 | build/manual/量测 | E1(`pnpm check` 退出 0)、E2(`pnpm build` 与预算通过)、E3(实际入口 1233 项检查 1229 通过、含气泡锚定/箭头/翻转/底栏折行/非模态关闭检查，控制台 0 错误、服务端日志 0 异常)、E4(账号/WHOIS 表默认与最小宽度几何通过；域名表表头/粘性/宽度通过，单元格 OpenProvider 徽标越界为改动前基线例外，见 E4) | PASS（本次改动无回归；域表既有基线例外见 E4） |
| AC-10 | 项目文档同步约定；设计/规格登记要求 | 文档集合 | 文档核对 | E5(DESIGN.md、frontend-table-design.md、table README、display-options-tabs.md、column-order-drag.md、whois-lookup.md、README.md、规格清单、设计与规格正文一致；含固定底栏恢复按钮、锚定触发按钮气泡/箭头、说明信息卡/键帽/按钮提示；未把自适应列宽写成已交付) | PASS |

### 验证证据

- E1（测试与检查）：`pnpm check` 退出码 0（2026-12-20 第三轮重跑，日志 `check-bubble1.log`）。typecheck 通过；Biome 检查 284 文件，0 error、224 warnings + 2 infos（均为既有文件，本次改动文件无新增 warning）；shared 8 文件/29 测试；server 50 文件/371 通过 + 2 跳过；desktop 5 文件/21 测试；web 9 文件/39 测试；ops 30；package-windows 5；package-electron 6。
- E2（构建）：`pnpm build` 退出码 0（2026-12-20 第三轮按 `build-bubble1.log`）。web 4930 modules transformed；首屏预算检查通过：`assets/index-CnUlflXg.js` 360.88 kB minified / 111.66 kB gzip；CSS `assets/index-mMbddWTp.css` 118.84 kB / 20.90 kB gzip；server build 完成。
- E3（实际入口与交互走查）：实际入口 `http://127.0.0.1:8765/` 运行最新构建（临时以 `--no-lan` 与 `DD_AUTH_MODE=off` 仅回环免密走查，`startedAt=2026-12-20T02:54:38.508Z`，`buildChanged=false`，页面加载 `index-CnUlflXg.js` + `index-mMbddWTp.css`）。Playwright 全量走查（仓库外脚本 `run_all.py`、结果 `verify_results.json`、日志 `run-bubble2.log`、截图 `layout-*.png` 等，目录 `C:\Users\Administrator\AppData\Local\Temp\opencode\dd-display-tabs\`）：1233 项检查 1229 通过、4 项失败均为 E4 既有域名表 OpenProvider 徽标越界；浏览器控制台/页面错误 0；服务端日志 `bad=0`（3096 条解析记录，`parseErrors=0`，仅既有 `DD_AUTH_MODE=off` 启动提示，无 warn/error/4xx/5xx），错误日志无非 ops 行。走查已查看截图为 `layout-accounts-1440-order.png`、`layout-accounts-1440-widths.png`、`layout-domains-1440-widths.png`、`layout-accounts-320-order.png`、`layout-accounts-320-widths.png`、`layout-domains-320-order.png`、`layout-whois-390-widths.png`、`layout-accounts-390-columns.png`、`layout-whois-1440-order.png`。
  - 三表规模与默认页签：账号表 7 列（必显 4/可选 3）、域名表 11 列（必显 5/可选 6，隐私默认隐藏）、WHOIS 结果表 16 列（必显 6/可选 10，WHOIS 服务器默认隐藏）；打开后标题“显示选项”、三页签“显示列/列顺序/列宽”顺序正确，“显示列”默认激活，其余页签内容 `hidden` 且不进入 Tab 顺序；固定列只读行与可选列复选框顺序/默认勾选正确；底栏右侧固定“恢复全部默认/完成”且默认可用，显示列页签无左侧恢复按钮；列顺序/列宽页签底栏左侧出现对应恢复按钮且默认禁用。
  - 页签与键盘：点击、方向键循环、Home/End 切换并聚焦目标页签，roving `tabIndex` 为 `[0,-1,-1]`；`aria-selected`/`aria-controls`/`role=tabpanel`/`aria-labelledby` 解析一致；Tab 从激活页签进入当前内容与底栏可用按钮，不进入隐藏面板；`aria-live=polite` 区域跨页签保留；恢复按钮禁用时焦点转到当前激活页签。
  - 显隐与持久化：域名表勾选/取消“隐私”“自动续费”、WHOIS 表勾选/取消“WHOIS 服务器”“注册局”后表格列与“列顺序”页签“（隐藏）”标注即时更新，仅 `columns` 变化，顺序/列宽不变；刷新后保持且重新打开默认“显示列”；各恢复默认后回到默认显隐。
  - 列顺序与底栏：三表顺序页签列出全部数据列并标注隐藏列，页签内容区无恢复按钮；上移/下移与边界禁用正常；移动只改 `columnOrder`、渲染列宽不变、焦点留在同一移动按钮，移动到边界使该按钮禁用时焦点转到同列另一可用按钮；播报“已将“X”移动到第 N 列，共 M 列”；底栏左侧“恢复默认列顺序”默认禁用，触发后恢复默认并播报“已恢复默认列顺序，共 N 列”，按钮禁用时焦点转到当前“列顺序”页签；刷新保持；账号表表头整格拖动只改顺序，宽度/显隐/URL 不变，顺序页签同步反映，恢复默认列顺序恢复；320px 底栏可折行操作且保持焦点/播报。
  - 列宽与底栏：页签内容区仅“操作说明”信息卡，无输入/按钮控件；底栏左侧“恢复默认列宽”默认禁用，方向键 +8、Shift+ArrowRight +32、Home 最小、End 最大、Enter 恢复默认、双击恢复单列、拖动 +40 只改目标列、Esc 取消并恢复起始宽度、刷新后保持；恢复默认列宽只重置宽度并播报“已恢复默认列宽”，按钮随后禁用时焦点转到当前“列宽”页签；无自适应/逐列数值/±8/密度/分隔模式控件/文案。
  - 全局恢复与非模态关闭：三表底栏右侧“恢复全部默认”重置显隐/顺序/列宽并同步表格与底栏左侧禁用态，保持当前页签并播报“已恢复全部默认设置”；“完成”关闭后 `aria-expanded=false` 且焦点回到“显示选项”触发按钮，重开默认“显示列”；再次点击触发按钮可切换关闭；点击页面空白或按 Esc 面板保持打开、`aria-expanded=true`。
  - 布局与气泡：3 表 × 5 视口（1440×900/1280×900/1700×950/390×844/320×700）气泡均锚定触发按钮（`aria-haspopup="dialog"`、`aria-expanded=true`）：桌面宽 360px、左缘优先对齐触发按钮并在视口左右夹取；390/320 相对工具栏卡片左右各 8px（320 宽 278px）；面板位于按钮下方间隔 12px，320×700 的域名表与 WHOIS 表下方不足时 `data-placement="above"` 翻到按钮上方；箭头显示且水平对齐触发按钮中心（如账号 1440 触发按钮中心 793、箭头中心约 794；域名 320 上方模式箭头中心 155 对齐按钮中心），位于气泡上/下沿外，整块含箭头均在视口内。1280×560 短视口将触发按钮滚到视口底部后打开：`placement=above`，面板 bottom 473.77 与按钮 top 485.77 间隔 12，箭头 bottom 482.25 指向按钮，面板 top 136.97 仍在视口内，头/页签/底栏固定且仅 `.display-body` 滚动。标题/页签/底栏固定，仅 `.display-body` 纵向滚动；`.order-list` 无自身滚动且 `scrollHeight==clientHeight`；顺序长列表滚动到底仍保持头尾固定；默认“显示列”视图高度不含顺序/列宽内容；三表各视口页面无横向溢出；打开状态 resize 1440→1100×720→1440 后仍按触发按钮重新定位并适配。
  - 底栏折行与按钮边界：桌面/390 底栏单行，左侧恢复按钮与右侧“恢复全部默认/完成”分组；320px 宽下底栏自然折为两行（如账号表列顺序：左侧恢复按钮行 top≈593、右侧两按钮行 top≈637，均在面板底栏内，页面无横向滚动），仍可完成恢复操作。所有视口页脚按钮矩形均位于底栏与面板范围内。
  - 操作说明信息卡与按钮提示：3 表 × 5 视口（1440/1280/1700/390/320）均渲染 `.display-guide`：`info` 图标 + “操作说明”标题（12px/650）+ 3 条分点（12px/1.6，`.display-guide-label` 加粗标签）；实测背景 `rgb(234,242,253)`、边框 `rgb(185,211,245)`、内边距 `10px 12px`、圆角 `6px`，正文对信息底对比度 7.31:1（标签 14.63:1、图标 6.28:1、键帽文字 16.5:1）；列宽页签 9 个 `.display-key`（←/→/Shift/Home/End/Enter/Esc）且 `.display-shortcut` 不拆行，全部键帽与分项均在信息卡与内容框内、无横向溢出；列顺序/列宽页签无重复 `.display-section-label`（仅显示列保留“可见列”）；说明卡“恢复范围”已改为“底栏…”文案并与底栏按钮对应；上移/下移按钮 `title` 与 `aria-label` 同步，恢复默认列顺序/列宽/全部默认按钮 `title` 补充对应范围；信息卡为静态内容，不增加 Tab 停靠点。
- E4（表格与面板几何量测）：
  - 账号表：默认 `<th>` 宽 44/200/130/90/120/100/196/112/280，全部列 Home 至最小宽度 180/120/84/108/96/112/108；表头与把手重叠 0、无表头文案溢出、单元格越界 0；`.col-check`/`.col-actions` `position:sticky` 且背景 `rgb(255,255,255)` 不透明；表头拖动与刷新持久化通过。
  - WHOIS 结果表：默认 15 可见列 `<th>` 宽 220/104/200/110/84/240/180/110/110/230/200/200/92/160/92，最小宽度 160/96/140/104/76/180/140/104/104/160/160/160/84/140/84；重叠 0、无表头文案溢出、单元格越界 0；无粘性选择/操作列。
  - 域名表：默认 10 可见列 `<th>` 宽 230/148/108/116/112/140/180/88/78/196，表头与把手重叠 0、无表头溢出；`.col-check`/`.col-actions` `position:sticky` 且背景不透明白底。**既有基线例外**：注册商列 OpenProvider 行的 `.provider-badge` 在默认列宽 112px 时右缘越过单元格右边界 2.59px（每行 1 例，共 4 行），最小列宽 100px 时越界 14.59px；面板关闭的基线截图 `domains-1440-closed-baseline.png` 同样存在，组件/CSS 改动仅涉及 `DisplayPanel.tsx` 与 `styles.css` 的显示选项部分，不涉及 `DomainTable.tsx`/`ProviderBadge`/列配置/表格协议，属改动前既有基线，非本次引入。最小宽度探测另记录域名表“自动续费”列表头在 76px 时单行省略（`scrollWidth>clientWidth`，与把手重叠仍为 0），日志 `min_widths.log`、截图 `min-width-*.png`。以上既有问题按本规格非目标（不改列配置/单元格模板/表格样式）未修改，不写作已通过，待用户决定是否另行处理；第三轮验证 4 项失败仍全部为该既有基线例外。
- E5（文档同步）：已更新 [DESIGN.md](../../DESIGN.md) 的 Display 规则/说明区与验收、[frontend-table-design.md](../design/frontend-table-design.md) 的 DisplayPanel 复用/底栏/气泡锚定/操作说明信息卡规则、[表格组件 README](../../apps/web/src/components/table/README.md) 的 DisplayPanel 条目、[display-options-tabs.md](../design/display-options-tabs.md) 的第三轮反馈/信息架构/气泡布局/固定底栏/说明文字与按钮提示/机制图/决策/复用清单/验证计划、[column-order-drag.md](../design/column-order-drag.md) 的列顺序页签/底栏恢复/说明卡说明、[whois-lookup.md](../design/whois-lookup.md) 的显示选项三页签气泡描述、[README.md](../../README.md) 的表格特性与文档索引、[规格清单](README.md) 的 SPEC-0016 状态；设计说明与规格状态、任务、RTM 与本证据同步；未把自适应列宽写成已交付。

### 规格变更记录

- 2026-12-20：根据用户对“显示选项”过长、建议页签分组的反馈，以及用户确认的“页签分组 + 本轮只分组现有能力 + 先写设计说明与规格”，新建 SPEC-0016(Draft) 与设计说明；待确认后实现。
- 2026-12-20：用户确认设计说明与 SPEC-0016，状态改为 Accepted 并进入实现；明确列顺序移动到边界时，原方向按钮因禁用不可聚焦，焦点转到同列另一可用移动按钮。
- 2026-12-20：实现走查发现仅限制最大高度会在窄屏/矮视口把内容区压到不可用，且在 320px 宽度下弹层越出视口；补充按锚点上下剩余视口空间限高与不足时翻转到工具栏卡片上方的布局规则，AC-07 同步补充翻转条件与窄屏相对锚点 8px 约束。
- 2026-12-20：键盘走查发现恢复默认列顺序/列宽触发后按钮禁用会把焦点丢到 body；明确恢复动作使按钮自身禁用时焦点转到当前激活页签，设计说明与 AC-04/AC-05 同步。
- 2026-12-20：实现完成并验证：三页签、默认显示列、固定头尾与单一内容滚动、恢复/关闭回焦、aria-live 播报与 320×700 翻转布局；`pnpm check`（重跑）与 `pnpm build` 通过；实际入口走查 976 项 972 通过，4 项均为域名表 OpenProvider 徽标既有越界，控制台/服务端日志无异常；任务 T-01–T-03 与 RTM 已回写。
- 2026-12-20：文档同步 DESIGN.md、frontend-table-design.md、table README、column-order-drag.md、whois-lookup.md、README 索引与规格清单；域名表既有单元格越界（2.59px@默认112px、14.59px@最小100px）与最小宽度“自动续费”表头省略为改动前基线、不在本规格范围，记录于 E4 待用户决定是否另行修复。
- 2026-12-20：用户第二轮反馈描述文字排版样式平淡，建议分点、更清晰，补充按钮/功能文案（可放入 information）并合并重复；据此在 DisplayPanel/styles 中新增 `.display-guide` 信息卡（info 图标+标题+3 条分点+加粗标签）、`.display-key` 键帽与 `.display-shortcut` 不拆行组合，移除列顺序/列宽页签重复的区内标题，列宽说明移至恢复按钮上方，并为上移/下移与各恢复按钮补充 `title` 范围提示；设计说明、AC-04/AC-05/AC-07、任务与文档同步。
- 2026-12-20：第二轮实现验证：`pnpm check` 退出 0（284 文件 0 error，224 warnings + 2 infos）、`pnpm build` 通过（`index-Bw_cVrWM.js` 360.88 kB minified / 111.66 kB gzip）；实际入口最终走查 1009 项检查 1005 通过，4 项失败仍全部为域名表 OpenProvider 徽标既有基线；3 表 × 5 视口操作说明信息卡/键帽无溢出，控制台 0 错误、服务端日志 0 异常；E1–E5 与 RTM 已按最终结果更新。
- 2026-12-20：用户第三轮反馈：保留三段式；将页签内常用恢复按钮拎出到底部固定底栏方便点击（列宽页签类似）；参考 Cloudflare 将弹窗改为锚定“显示选项”按钮旁的气泡窗口。经交互式确认：底栏采用单行固定底栏（左侧当前页签恢复，右侧恢复全部默认 + 完成，320px 极窄视口自动折行）；保持现有完成/再次点击关闭方式，不新增点外部或 Esc 关闭。据此新增 `anchorRef?` 并在三张表触发按钮接 `ref`/`aria-haspopup="dialog"`；实现指向箭头（后抽取为共享 `.popover-arrow`/`AnchoredPopover`）、触发按钮锚定/水平夹取/上下翻转、固定底栏 `.display-footer` 与专属恢复按钮迁移；说明卡恢复范围文案改为“底栏…”，同步 AC-01/02/04/05/06/07/08/10、任务 T-04 与设计文档。
- 2026-12-20：第三轮实现验证：`pnpm check` 退出 0（284 文件 0 error，224 warnings + 2 infos，测试全过；日志 `check-bubble1.log`）、`pnpm build` 通过（`index-CnUlflXg.js` 360.88 kB minified / 111.66 kB gzip，`index-mMbddWTp.css` 118.84 kB / 20.90 kB gzip；日志 `build-bubble1.log`）；实际入口 `http://127.0.0.1:8765/` 全量走查 1233 项检查 1229 通过，4 项失败全部为域名表 OpenProvider 徽标既有基线；3 表 × 5 视口气泡锚定/箭头/翻转/固定底栏/320px 折行通过，短视口上方翻转与点外部/Esc 不关闭通过；控制台 0 错误、服务端日志 0 异常；E1–E5、RTM 与 T-04 按最终结果更新。
- 2026-12-20：第五轮修订：按用户反馈，域名页推开式详情抽屉打开时气泡改为避让到抽屉左侧主内容区；共享气泡改为支持点击外部与 Esc 关闭（筛选等同取消丢弃草稿，显示选项保留即时偏好；Esc/明确按钮回焦，点外不抢焦点）。本规格中关于关闭方式的旧描述与第三轮“点外/Esc 不关闭”证据作为历史记录保留，当前基线见 [SPEC-0017](0017-anchored-popover-panels.md) 第五轮修订与 [anchored-popover-panels.md](../design/anchored-popover-panels.md)。
