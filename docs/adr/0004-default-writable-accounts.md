# ADR-0004：账号默认可写，保留账号级只读安全阀

- 状态：Superseded by [ADR-0005](0005-account-csv-source-and-no-mode.md)（2026-12-21 彻底移除账号只读/可写模式）
- 日期：2026-12-14
- 关联：[域名注册商 API 接入状态与限制](../provider-api-notes.md)、[API 契约](../design/api-contract.md)、[OpenProvider 真实接入](../design/openprovider-live.md)、[ADR-0005](0005-account-csv-source-and-no-mode.md)

## 背景

早期实现把新账号默认设为 `read_only`，切换 `read_write` 需要额外勾选风险确认。实际使用中，15 个 live 账号全部停留在只读状态，NS 变更入口长期不可用；用户需要先逐个编辑账号才能执行本来已经实现的核心操作。

这一默认值把“避免误写”放在“功能可用”之前，适合首次接入和只读验收，但不符合当前单用户本地控制台的使用方式。

## 决策

- 新建账号、目录导入和旧版 Spaceship 配置导入默认 `read_write`。
- 通过一次性数据库迁移把已有 live `read_only` 账号改为 `read_write`（`apps/server/drizzle/0002_default_writable.sql`）。
- 保留 `read_only` 模式作为账号级安全阀；用户可随时在账号编辑弹窗切回只读。
- 移除“每次切换可写必须勾选风险确认”的前端门槛；账号表单保留可写含义说明。
- OpenProvider 同步开放 NS 写入能力：`OPENPROVIDER_CAPABILITIES.updateNameservers=true`，通过 `PUT /v1/domains/{id}` 写入并在写入后回读。
- 导入和同步不会自动执行 NS 变更；所有写入仍必须经过 NS 向导或域名详情抽屉的预览与确认。

## 写入门禁

```mermaid
flowchart LR
  A[账号 mode] -->|read_only| B[NS 向导禁用该账号域名]
  A -->|read_write| C[预览 diff 与风险]
  C --> D{用户确认执行?}
  D -->|否| E[不写入]
  D -->|是| F[Idempotency-Key + 逐域名写入]
  F --> G[回读注册商当前 NS]
  G -->|与目标一致| H[succeeded]
  G -->|不一致或失败| I[unknown / failed]
```

## 后果

- 减少“先改账号模式才能改 NS”的重复操作，默认路径可直接使用核心功能。
- 误操作会直接作用到真实注册商；缓解措施是预览、显式确认、幂等键、逐域名结果、写入后回读，以及可随时切回只读。
- 已有账号的只读设置会被迁移覆盖；需要继续保护的账号必须在迁移后手动切回只读。
- OpenProvider 的 `ns_group` 清空路径尚未用真实域名验证，预览会对这类域名显示风险提示。

## 备选方案

- **保持默认只读**：更安全，但用户已明确要求默认可用；每次操作都要先改账号模式，摩擦过高。
- **彻底移除只读模式**：实现更简单，但失去账号级安全阀，误操作影响面更大。
- **全局写开关**：能统一控制，但当前是单用户本地应用，账号级开关已经够用，新增全局状态会增加界面与迁移成本。

## 验证

- `pnpm typecheck`、`apps/server` 测试通过。
- 新账号默认模式、目录导入默认模式、显式 `read_only` 保留均有测试覆盖。
- OpenProvider 写入请求体、回读、`ns_group` 清空和错误映射有 fixture 测试。
- 本轮不执行真实 NS 变更；真实写入验证留待指定测试域名。
