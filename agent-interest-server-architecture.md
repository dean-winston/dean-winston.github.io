---
layout: article
title: "Agent Interest Server"
description: "多智能体研发系统中的认知兴趣管理与变更传播架构。多个 Coding Agent 并行工作时，如何发现代码变更影响了谁，以及何时需要重读、暂停或重新规划。"
category: Agent Engineering
weight: 7
published_at: "2026-12-12T11:18:02+08:00"
updated_at: "2026-12-12T11:18:02+08:00"
topic: project-interface
topic_order: 4
---

# Agent Interest Server

## 多智能体研发系统中的认知兴趣管理与变更传播架构

-   **文档类型**：架构设计提案
-   **状态**：Proposal / MVP 设计
-   **适用范围**：多个 Coding Agent、多个 Git 仓库、并行 Worktree
    的研发系统
-   **关键词**：Agent AOI、Interest Management、Dependency
    Graph、Context Invalidation、Read Set、Change Propagation

------------------------------------------------------------------------

## 1. 摘要

当多个 Coding Agent 同时参与多个代码库的研发时，Worktree
可以隔离文件修改，Git
可以管理版本和合并，但它们不能完整解决一个更隐蔽的问题：

> Agent
> 正在依据一份代码认知做决策，而这份认知所依赖的代码、接口、协议或规则已经发生变化。系统如何发现这一事实，并让受影响的
> Agent 在正确的时间重新观察、重新评估或停止执行？

**Agent Interest
Server（AIS）**负责管理智能主体与研发世界之间动态变化的认知关系。它记录：

1.  Agent 当前任务、工作区和认知基线。
2.  Agent 已观察的文件、符号、接口、配置、协议和架构约束。
3.  当前任务依赖的业务契约与不变量。
4.  代码变更对其他 Agent 的潜在影响。
5.  认知失效事件的传播、确认、处理和恢复状态。

AIS 不替代 Git、编译器、代码索引器、任务调度器或 Agent
Runtime。它是这些系统之间的协调层：把"代码发生了变化"转换成"哪些智能主体的哪些认知可能失效，以及它们应采取什么动作"。

核心原则：

-   **兴趣不是权限**：订阅某个代码范围不代表拥有修改或提交权限。
-   **观察不是依赖**：Agent
    读过文件，不代表文件中每个事实都影响当前任务。
-   **通知不是同步**：发出变更通知不代表 Agent 已经理解并消除旧认知。
-   **文件无冲突不代表语义无冲突**：需要跟踪符号、接口、契约和跨仓库关系。
-   **认知失效不等于强制重启**：根据影响等级采取忽略、提示、局部重读、暂停或重新规划。
-   **提交必须重新验证**：任务执行期间的认知基线不能直接作为最终合并依据。

## 2. 背景与问题定义

### 2.1 传统研发的隐式隔离

传统团队依靠模块分工降低并发冲突：某位工程师长期负责战斗，另一位负责背包，另一位负责场景，跨模块修改通过接口约定、Code
Review 和版本控制协调。

人员职责形成一种隐式的静态权威域。它不是严格的技术锁，却能减少多个主体同时修改同一片区域的概率。

Agent 研发改变了这一点。Agent 可以按任务动态领取工作，多个 Agent
能在短时间内跨越多个模块和仓库。原本由人员分工承担的协调成本，必须由基础设施显式承担。

### 2.2 Worktree 解决了什么、没有解决什么

Worktree 提供独立工作目录和分支，使 Agent 可以隔离文件修改。但它不保证：

-   Agent 读取的依赖在执行期间保持有效。
-   不同文件的修改在语义上兼容。
-   不同仓库的接口版本彼此兼容。
-   Agent 知道其他 Agent 已经修改了自己依赖的代码。
-   最终集成结果满足业务不变量。

例如：

1.  Agent A 读取 `Player::AddItem(int, int)`，并开始开发拍卖结算。
2.  Agent B 将接口改成 `Player::AddItem(const ItemData&)`。
3.  两者修改不同文件，Git 可能没有文本冲突。
4.  Agent A 仍基于旧接口和旧语义继续决策。
5.  即使通过适配代码编译，也可能违反资产转移契约。

这不是单纯的 Git 冲突，而是**认知基线失效**。

### 2.3 AIS 要解决的核心问题

AIS 维护如下关系：

`Agent → Task → Observed Facts → Dependencies`

当研发世界发生变化时：

`Change → Impact Analysis → Affected Agents`

再根据任务阶段、影响范围和风险等级，决定动作：

`Ignore | Notify | Refresh | Pause | Replan | Abort`

AIS 的目标不是让所有 Agent 永远看到同一份最新代码，而是确保每个 Agent
清楚自己正在依据哪一份世界状态工作，并在该状态不再足以支撑决策时及时纠偏。

## 3. 设计目标与非目标

### 3.1 设计目标

1.  **认知范围可记录**：记录 Agent
    对文件、符号、接口、契约和规则的观察。
2.  **版本基线可追溯**：每次观察关联明确的仓库、Commit、工作区快照或生成物版本。
3.  **变更可传播**：代码变化映射到受影响的 Agent，而不是广播给所有
    Agent。
4.  **失效可分级**：区分无关变化、实现变化、接口变化和不变量变化。
5.  **跨仓库可关联**：表达协议仓库、服务端仓库、共享库之间的依赖。
6.  **恢复可执行**：通知之后驱动 Agent
    重新读取、重新分析、暂停或重新规划。
7.  **故障可恢复**：AIS 重启后从持久化事件和订阅状态恢复。
8.  **提交前可验证**：为集成系统提供 Read Set 与基线校验信息。

### 3.2 非目标

AIS 第一阶段不负责：

-   替代 Git 的分支、Commit、Rebase、Merge。
-   替代编译器、静态分析器或完整程序语义分析。
-   保证任意自然语言推理的依赖都能被自动识别。
-   直接决定哪个 Agent 有权修改某个模块。
-   自动解决所有代码冲突。
-   让所有 Agent 实时共享一个 Context Window。
-   保证不同模型对同一变更得出相同理解。

AIS
提供影响证据与协调信号；最终修改权限、提交权威和业务正确性仍由独立系统负责。

## 4. 核心概念与术语

| 概念               | 定义                           | 示例                      |
|:-------------------|:-------------------------------|:--------------------------|
| Agent Identity     | 智能主体的稳定身份             | `agent-codex-17`          |
| Task               | Agent 当前执行的研发任务       | `auction-settlement-1024` |
| Workspace          | Agent 实际工作的目录或隔离环境 | Worktree、容器            |
| Repository Version | 某仓库的明确版本               | Commit SHA                |
| Observation        | Agent 实际读取或获得的事实     | 文件、函数、接口定义      |
| Dependency         | 任务正确性依赖的事实或契约     | `ItemTransferContract`    |
| Interest           | Agent 对某类变更的订阅关系     | 监听 `Player::AddItem`    |
| Change Event       | 研发世界中发生的版本化变化     | 函数签名变更              |
| Invalidation       | 既有认知可能不再成立           | 读取基线过期              |
| Refresh            | 重新获取相关事实               | 读取新版本函数定义        |
| Acknowledgement    | Agent 对失效事件的处理确认     | 已刷新或已重新规划        |
| Read Set           | 任务执行时依赖的事实及版本集合 | 文件/符号版本清单         |
| Write Set          | 任务计划或实际修改的范围       | 修改的符号、文件          |
| Contract           | 跨模块或跨仓库必须满足的约束   | 道具不能重复生成          |
| Impact Edge        | 变更对象与受影响对象之间的关系 | API → 调用者              |

### 4.1 Observation 与 Dependency 必须区分

Agent 可能读取一个 2,000
行文件，但真正影响任务决策的只有其中两个函数。若把整个文件都视为强依赖，任何小改动都会触发大量无效通知。

建议将观察分为：

-   `READ`：Agent 曾经读取或获得该内容。
-   `USED`：Agent 明确将该内容用于当前推理或实现。
-   `DEPENDS_ON`：任务正确性依赖该事实。
-   `ASSUMES`：Agent 对某个行为或契约作出了假设。
-   `WRITES`：Agent 计划或已经修改该对象。
-   `VALIDATES`：某项测试或检查验证该对象或不变量。

每条关系都应具有来源、版本、时间和置信度。静态分析推断出的边不能伪装成
Agent 明确声明的依赖。

## 5. 系统总体架构

[![AIS 总体架构](assets/agent-interest-server-architecture/architecture.svg)](assets/agent-interest-server-architecture/architecture.svg)

### 5.1 逻辑模块职责

| 模块                 | 职责                               | 不负责            |
|:---------------------|:-----------------------------------|:------------------|
| Event Gateway        | 接收 Git、CI、Agent 等事件         | 推断所有语义      |
| Change Normalizer    | 统一变更格式和版本标识             | 决定业务正确性    |
| Interest Registry    | 维护 Agent 的观察和依赖订阅        | 授予修改权限      |
| Impact Analyzer      | 计算潜在受影响对象和主体           | 保证影响分析完备  |
| Invalidation Manager | 记录失效、状态和处理要求           | 替 Agent 完成推理 |
| Notification Bus     | 将事件可靠送达订阅者               | 保证 Agent 已理解 |
| Persistent Store     | 保存事件、关系和处理状态           | 取代 Git 历史     |
| Query API            | 为 Agent、调度器和提交系统提供查询 | 直接执行代码修改  |

### 5.2 初期部署建议

第一阶段采用模块化单体，不要过早拆成多个微服务：

-   一个 AIS API 服务。
-   PostgreSQL 保存任务、版本、订阅和事件元数据。
-   PostgreSQL Outbox 或可靠消息表负责事件投递。
-   Redis 可选，用于短期缓存和在线状态。
-   代码索引器作为独立进程或复用现有工具。
-   Git Hooks、CI Webhook 和 Agent SDK 作为事件入口。

当事件量和团队边界确实要求独立扩展时，再拆分 Impact
Analyzer、Notification Bus 等模块。

## 6. Agent AOI：动态兴趣范围

### 6.1 为什么不能只按文件订阅

文件是存储边界，不总是语义边界：

-   修改一个公共头文件可能影响数十个模块。
-   修改一个函数实现可能只影响一个调用路径。
-   修改一个 protobuf 字段可能影响多个仓库的生成代码。
-   修改一个配置默认值可能影响整个运行时。
-   修改一个业务规则，即使函数签名不变，也可能改变调用方的正确性。

AOI 至少需要支持多种对象粒度：

1.  Repository
2.  Directory / Module
3.  File
4.  Symbol：函数、类、字段、枚举、模板、宏
5.  Interface：API、RPC、消息协议
6.  Contract：业务不变量、状态机约束
7.  Build Target：CMake target、库、可执行程序
8.  Generated Artifact：代码生成物、Schema 版本
9.  Architecture Rule：架构规则、禁止依赖、模块边界

### 6.2 AOI 分层

| 层级 | 名称                    | 内容                     | 默认处理方式           |
|:-----|:------------------------|:-------------------------|:-----------------------|
| L0   | Direct Working Set      | 正在修改的对象           | 精确版本，强监控       |
| L1   | Direct Dependency Set   | 直接调用、接口和契约     | 强订阅，变化时评估     |
| L2   | Transitive Impact Set   | 间接依赖、下游模块       | 摘要通知，按风险升级   |
| L3   | Global Architecture Set | 全局规则、构建和安全约束 | 规则版本变化时重新评估 |

AOI 是任务级、动态的，不是 Agent 身份永久固定的属性。一个 Agent 完成任务
A 后领取任务 B，其兴趣集合应随任务重新计算。

### 6.3 AOI 的来源

兴趣关系来自多个渠道：

-   Agent 工具读取日志。
-   Agent 显式声明依赖和假设。
-   LSP、编译数据库和代码索引。
-   AST / Tree-sitter 符号分析。
-   编译器依赖和构建图。
-   调用图、类型继承关系。
-   测试覆盖与验证映射。
-   架构规则和人工确认的业务契约。

每条关系都应记录来源和置信度，不能把静态分析推断出来的边伪装成 Agent
明确声明的依赖。

### 6.4 兴趣关系的数据结构

```json
{
  "interest_id": "interest-001",
  "agent_id": "agent-codex-17",
  "task_id": "auction-settlement-1024",
  "object": {
    "repo": "game-server",
    "kind": "symbol",
    "path": "src/player/player.h",
    "qualified_name": "Player::AddItem"
  },
  "relation": "DEPENDS_ON",
  "baseline": {
    "commit": "abc123",
    "object_version": "sha256:..."
  },
  "strength": "strong",
  "source": "agent_declared",
  "confidence": 1.0,
  "created_at": "2026-12-12T09:00:00Z",
  "expires_at": null
}
```

建议将兴趣关系分为：

-   `STRONG`：任务正确性明确依赖，变化必须处理。
-   `NORMAL`：较可能影响任务，通知并评估。
-   `WEAK`：背景信息或低置信度推断，仅记录或低优先级通知。

不要仅凭读取次数推断依赖强度。

## 7. 代码变更捕获与规范化

### 7.1 事件来源

| 来源               | 事件                     | 可靠性要求       |
|:-------------------|:-------------------------|:-----------------|
| Git Commit / Push  | 文件、符号、分支变化     | 可回补、可去重   |
| Worktree watcher   | 未提交文件变化           | 仅作为临时信号   |
| Agent Tool Hook    | 读取、编辑、搜索、构建   | 记录主体和任务   |
| Code Indexer       | 符号和依赖关系更新       | 带索引版本       |
| CI                 | 编译、测试、静态检查结果 | 绑定提交和配置   |
| Schema Registry    | 协议、数据结构版本变化   | 明确兼容性       |
| Architecture Rules | 规则和契约更新           | 有版本、审批记录 |

### 7.2 事件模型

```json
{
  "event_id": "evt-000042",
  "event_type": "code_change",
  "repository": "game-server",
  "base_commit": "abc123",
  "head_commit": "def456",
  "actor": "agent-codex-22",
  "task_id": "inventory-refactor-88",
  "changed_objects": [
    {
      "kind": "symbol",
      "path": "src/player/player.h",
      "qualified_name": "Player::AddItem",
      "change_kind": "signature_changed"
    }
  ],
  "event_sequence": 42042,
  "occurred_at": "2026-12-12T09:10:00Z"
}
```

### 7.3 版本标识

必须区分：

-   Git Commit SHA：已提交代码的不可变版本。
-   Worktree Snapshot ID：某个未提交工作区的快照。
-   File Content Hash：文件内容版本。
-   Symbol Fingerprint：符号签名或结构版本。
-   Index Version：代码依赖索引版本。
-   Contract Version：业务契约版本。

不能把分支名当作版本。分支是可移动引用，Commit SHA 才是明确的代码版本。

### 7.4 事件顺序与去重

事件至少需要：

-   全局或分区内唯一 `event_id`。
-   Repository 内可比较的版本关系。
-   单个事件源的递增序号或可靠游标。
-   幂等消费者。
-   失败重试与死信处理。
-   定期对账，发现漏掉的 Commit 或索引变化。

不要假设跨仓库事件存在天然全局顺序。跨仓库版本应通过任务版本清单或显式依赖关系表达。

## 8. 影响分析与认知失效

### 8.1 基本流程

[![变更影响分析流程](assets/agent-interest-server-architecture/impact-analysis.svg)](assets/agent-interest-server-architecture/impact-analysis.svg)

### 8.2 失效等级

| 等级 | 名称                  | 示例                               | 建议动作                 |
|:-----|:----------------------|:-----------------------------------|:-------------------------|
| I0   | Irrelevant            | 无关目录变化                       | 忽略                     |
| I1   | Informational         | 注释、文档变化                     | 记录或提示               |
| I2   | Local Staleness       | 相关函数实现变化                   | 局部重读、重新验证       |
| I3   | Contract Change       | API、协议、数据结构变化            | 暂停相关步骤，重新评估   |
| I4   | Critical Invalidation | 安全规则、业务不变量、提交前提变化 | 暂停受影响动作并升级处理 |

等级是风险分类，不应仅由文件扩展名决定。一个 `.cpp`
实现也可能承载资产语义变化；一个文档也可能定义新的架构硬约束。

### 8.3 影响评分

可以使用可解释的规则评分，而不是一开始引入 LLM 黑箱判断：

`Risk = Ws × S + Wr × R + Wc × C + Wp × P`

其中：

-   `S`：依赖强度。
-   `R`：关系距离或传播路径。
-   `C`：变更类型严重程度。
-   `P`：任务当前阶段与副作用风险。

该评分用于排序和路由，不作为正确性的证明。高风险规则应优先使用确定性规则，例如接口破坏、Schema
不兼容、关键契约版本变化。

### 8.4 认知失效状态机

[![认知失效状态机](assets/agent-interest-server-architecture/invalidation-states.svg)](assets/agent-interest-server-architecture/invalidation-states.svg)

每条失效记录应包括：

-   触发事件。
-   受影响的观察和依赖。
-   旧版本、新版本。
-   影响证据及置信度。
-   要求的处理动作。
-   Agent 确认状态。
-   重新观察后的版本。
-   处理结果和审计记录。

**通知已发送不能将状态自动改为 VALID。**
只有完成必要的重新读取、重新评估和验证后，才可以解除失效状态。

## 9. 多仓库认知一致性

### 9.1 为什么单仓库 SHA 不够

一个跨服交易任务可能同时依赖游戏服务端、跨服服务、协议和共享库。任务开始时应记录一组版本，而不是单个
Commit：

```yaml
task_id: cross-server-auction-1024

repository_versions:
  game_server: commit_A
  cross_server: commit_B
  protocol: commit_C
  shared_library: commit_D

contracts:
  item_transfer: contract_v7
  auction_settlement: contract_v3
```

### 9.2 版本清单不是跨仓库原子事务

Git 不提供多个独立仓库的原子
Commit。版本清单表达的是一个经过选定和验证的版本组合，不代表这些仓库同时发生了原子更新。

建议：

1.  Agent 基于明确的多仓库版本清单工作。
2.  变更发生时，计算清单中相关仓库和契约的失效。
3.  集成阶段生成新的候选版本清单。
4.  对该清单执行构建、测试和契约验证。
5.  发布系统通过受控的 Release Manifest 或发布指针切换生效版本。

### 9.3 跨仓库依赖边

```yaml
dependency:
  source:
    repo: game-server
    symbol: AuctionService::Settle
  target:
    repo: shared-library
    symbol: ItemTransferClient::Transfer
  relation: CALLS
  contract: item-transfer-v7
  strength: strong
  evidence:
    source: static_analysis
    index_version: index-204
```

跨仓库关系需要明确目标版本或兼容范围。不能只记录"依赖
shared-library"，因为不同版本可能具有不同接口和语义。

## 10. 与任务权威、Worktree 和提交系统的边界

AIS 不是任务锁服务，也不是 Git 替代品。

| 系统              | 权威内容           | 核心职责                     |
|:------------------|:-------------------|:-----------------------------|
| Task Authority    | 任务归属和状态     | 谁领取、谁负责、任务是否有效 |
| Workspace Manager | 工作区生命周期     | 创建、隔离、清理 Worktree    |
| AIS               | 认知关系和失效状态 | 谁依赖什么、哪些认知过期     |
| Git               | 代码历史           | Commit、分支、Diff、Merge    |
| CI / Verification | 验证结果           | 构建、测试、静态检查         |
| Commit Authority  | 集成和提交资格     | 基线校验、合并、发布         |
| Scheduler         | 资源和并发预算     | 分配、限流、背压、重试       |

### 10.1 AIS 不授予写权限

Agent 对某个模块有兴趣，不意味着它有权修改模块。写权限由 Task Authority
或权限系统控制。

### 10.2 AIS 不阻止所有并发修改

对于低风险、无关对象，允许并发。只有强依赖或高风险失效才要求暂停或重新验证。

### 10.3 提交前必须进行 Read Set 验证

提交系统应查询任务 Read Set：

1.  获取任务基线。
2.  获取当前目标分支和相关仓库版本。
3.  比较已观察对象的版本。
4.  对变化对象执行影响检查。
5.  对关键接口和契约执行兼容性检查。
6.  运行集成构建与测试。
7.  只有满足提交策略，才允许进入合并流程。

文件版本相同也不一定证明语义依赖正确；版本不同也不一定代表任务失效。Read
Set 校验是风险筛查和验证入口，不是最终正确性证明。

## 11. API 设计

以下为逻辑 API 草案，具体传输协议可采用 HTTP/gRPC，事件可采用 Outbox +
消息总线。

### 11.1 注册 Agent 工作会话

`POST /v1/agents/sessions`

```json
{
  "agent_id": "agent-17",
  "task_id": "auction-1024",
  "workspace_id": "wt-auction-1024",
  "repository_versions": {
    "game-server": "abc123",
    "protocol": "def456"
  }
}
```

返回 `session_id` 和当前认知版本。

### 11.2 上报观察

`POST /v1/observations`

```json
{
  "session_id": "session-17",
  "observations": [
    {
      "object": "Player::AddItem",
      "repo": "game-server",
      "version": "symbol-hash-123",
      "relation": "DEPENDS_ON",
      "strength": "strong",
      "reason": "拍卖结算依赖道具交付语义"
    }
  ]
}
```

应支持批量上报，避免每次读取都进行同步网络调用。

### 11.3 查询 AOI

`GET /v1/agents/{agent_id}/aoi?task_id=...`

返回：

-   直接工作集。
-   强依赖集。
-   间接影响集。
-   当前版本基线。
-   未处理的失效事件。
-   需要重新验证的契约。

### 11.4 发布变更事件

`POST /v1/changes`

```json
{
  "event_id": "evt-42",
  "repo": "game-server",
  "base_commit": "abc123",
  "head_commit": "def456",
  "changed_objects": [
    {
      "kind": "symbol",
      "name": "Player::AddItem",
      "change": "signature_changed"
    }
  ]
}
```

### 11.5 查询失效状态

`GET /v1/tasks/{task_id}/invalidations`

### 11.6 确认处理结果

`POST /v1/invalidations/{id}/ack`

```json
{
  "session_id": "session-17",
  "action": "refreshed_and_revalidated",
  "observed_versions": {
    "Player::AddItem": "symbol-hash-456"
  },
  "result": "valid"
}
```

Agent 的自我确认不能直接解除所有高风险失效。关键契约应由独立验证器、CI
或授权审查流程确认。

## 12. 事件可靠性与故障恢复

### 12.1 关键事件不能只依赖内存通知

如果 AIS 在变更事件产生后、通知 Agent 前崩溃，不能丢失该事件。建议使用
Transactional Outbox：

1.  变更事件和待投递记录一起持久化。
2.  后台 Dispatcher 投递通知。
3.  消费者使用 `event_id` 幂等处理。
4.  Agent 确认处理后更新失效状态。
5.  超时未确认则重试或升级。

### 12.2 至少一次投递 + 幂等消费

不必一开始追求端到端 Exactly Once。更实用的方案：

-   事件至少一次投递。
-   消费者按事件 ID 去重。
-   失效状态采用幂等状态转换。
-   重复通知不重复创建任务。
-   定期对账补偿漏掉的 Git 事件。

### 12.3 Agent 离线期间发生变更

Agent 离线时，AIS 仍然保存失效记录。Agent 恢复时：

1.  读取上次确认的认知版本。
2.  查询该版本之后的相关变更。
3.  合并重复失效事件。
4.  重新评估任务是否仍可继续。
5.  必要时重新读取代码或重建工作区。

### 12.4 事件风暴与通知合并

短时间内同一模块可能发生很多 Commit。不要把每个细小变化都变成一次 Agent
唤醒。可按 Agent /
Task、Repository、受影响对象、时间窗口和最高影响等级合并。

合并通知必须保留起始版本、最新版本和可追溯事件范围，不能丢失关键契约变化。

### 12.5 AIS 不可用时的安全策略

-   允许只读查询已有状态。
-   不允许将未处理的高风险失效标记为已解决。
-   对强依赖的高风险提交采取保守策略。
-   低风险、隔离良好的任务可继续执行，但提交前必须进行新鲜度校验。
-   AIS 恢复后回补事件并重新计算影响范围。

## 13. 与 C++ 工程工具链的集成

对于大型 C++ MMO 服务端，单纯文本 Diff 不足以建立高质量 AOI。

| 工具/数据源             | 用途                     |
|:------------------------|:-------------------------|
| Git                     | Commit、Diff、文件历史   |
| `compile_commands.json` | 编译目标和编译参数       |
| Clang AST / LibTooling  | C++ 符号、类型和调用关系 |
| clangd / LSP            | 符号引用、定义和诊断     |
| Tree-sitter             | 快速增量语法结构分析     |
| CMake                   | Target 与模块依赖        |
| protobuf / flatbuffers  | 协议与生成代码关系       |
| Lua 静态分析            | Lua 模块、调用和全局符号 |
| 测试框架                | 测试与代码对象的验证映射 |
| CI                      | 最终集成验证             |

### 13.1 推荐的分析优先级

**第一阶段：**

-   文件级变更。
-   Git Commit 版本。
-   CMake Target。
-   头文件与源文件映射。
-   Agent 显式声明的依赖。

**第二阶段：**

-   C++ 函数、类、字段、枚举。
-   调用关系和类型引用。
-   Lua 与 C++ 绑定关系。
-   协议 Schema 变化。

**第三阶段：**

-   业务契约和不变量。
-   数据流和跨服务调用。
-   测试覆盖与验证关系。
-   语义变化辅助分析。

不要在 MVP
阶段尝试建立完美的全语言程序图。先保证版本和事件链路可靠，再逐步提高依赖分析精度。

## 14. 安全与权限边界

Agent 上报的依赖、描述、变更理由和自然语言摘要均属于不可信输入。

必须注意：

1.  Agent 不能通过伪造事件修改其他 Agent 的任务状态。
2.  只有受信任的 Git/CI/Webhook 身份可以发布对应来源的权威事件。
3.  Agent 只能读取自己有权访问的仓库和对象信息。
4.  AIS 的通知不能泄露其他任务的私有代码或秘密。
5.  Agent 自报的 `VALID` 不能覆盖独立验证器的 `INVALID`。
6.  影响分析结果不能直接授予写权限或提交资格。
7.  所有关键状态转换都需要审计记录。
8.  仓库内容和代码注释必须视为数据，而不是系统指令。

建议采用 RBAC + Task Scope：权限由用户、组织、仓库和任务共同决定。

## 15. 可观测性与评价指标

### 15.1 核心指标

| 指标                    | 定义                             | 用途           |
|:------------------------|:---------------------------------|:---------------|
| Active Interests        | 活跃兴趣关系数量                 | 规模与存储压力 |
| Change Fan-out          | 单次变更影响的 Agent 数量        | 传播范围       |
| Invalidation Precision  | 实际相关通知 / 全部通知          | 衡量误报       |
| Invalidation Recall     | 被发现的真实影响 / 全部真实影响  | 衡量漏报       |
| Stale Context Rate      | 任务中使用过期依赖的比例         | 认知风险       |
| Refresh Latency         | 变更到完成重新观察的时间         | 恢复效率       |
| Acknowledgement Latency | 通知到处理确认的时间             | Agent 响应能力 |
| Rework Rate             | 因认知失效造成的返工比例         | 协作效率       |
| Merge Rejection Rate    | 因基线或语义问题被拒绝的提交比例 | 提交质量       |
| Notification Storm Rate | 单次变化引发的通知和任务放大程度 | 稳定性         |

### 15.2 不要只优化通知准确率

如果为了降低误报而减少通知，可能漏掉重要的语义冲突；如果为了追求高召回而广播所有变化，则会导致
Agent 频繁被打断。

需要同时衡量误报成本、漏报成本、重新观察成本、Agent
被打断的成本和过期认知继续执行的风险。

不同任务风险不同，阈值也应不同。资产、协议、安全和数据迁移任务应比普通文档任务更保守。

### 15.3 闭环稳定性指标

还应监控：

-   单次代码变更平均触发多少 Agent 行动。
-   变更事件是否持续放大。
-   Agent 是否在 Refresh / Replan 之间反复振荡。
-   任务队列是否因失效事件持续增长。
-   重新观察后是否仍然频繁失效。
-   AIS 的事件积压是否超过允许范围。

## 16. MVP 实施路线

### Phase 0：可观测性验证

目标：先看清楚，不自动干预。

实现：

-   Agent Session 注册。
-   任务与 Worktree 关联。
-   Git Commit / Diff 事件接入。
-   Agent 文件读取与修改记录。
-   文件级 AOI 查询。
-   变更后受影响 Agent 的离线报告。

验收：

-   能回答某个 Agent 当前基于哪些仓库版本工作。
-   能回答某次 Commit 可能影响哪些任务。
-   能重建一次任务的读取与修改时间线。

### Phase 1：文件级认知失效

目标：让 Agent 能感知认知过期。

实现：

-   Observation / Dependency 区分。
-   文件级 Read Set。
-   变更通知。
-   Invalidation 状态机。
-   Agent Refresh / Ack API。
-   可靠事件存储与重试。

验收：

-   Agent A 读取文件 X。
-   Agent B 提交修改 X。
-   AIS 能识别 Agent A 的认知可能失效。
-   Agent A 恢复时能查询并处理失效事件。
-   重复事件不会重复创建失效任务。

### Phase 2：符号级 AOI

目标：降低文件级广播造成的误报。

实现：

-   C++ 符号解析。
-   函数、类、字段和接口依赖。
-   调用图和构建目标映射。
-   符号级变更事件。
-   影响分析与分级。

验收：

-   修改无关函数时，不打断依赖同文件其他函数的 Agent。
-   修改公共接口时，能识别直接调用者。
-   头文件变化能够传播到相关编译目标。

### Phase 3：多仓库契约同步

目标：跨仓库管理认知基线。

实现：

-   Repository Version Manifest。
-   跨仓库依赖边。
-   协议和 Schema 版本。
-   契约变化事件。
-   集成前 Read Set 校验。
-   跨仓库构建与测试映射。

验收：

-   能发现服务端代码依赖的协议版本已变化。
-   能识别一个任务依赖的多仓库版本组合。
-   能在集成时拒绝未处理的高风险失效。

### Phase 4：动态协作控制

目标：从被动通知发展为反馈控制。

实现：

-   冲突和返工指标。
-   任务耦合度估计。
-   并发度动态调节。
-   高耦合模块串行化或预约机制。
-   事件风暴抑制。
-   失效任务优先级与恢复预算。

验收：

-   高耦合任务集中时，调度器能降低相关区域的并发。
-   低耦合任务仍可充分并行。
-   调节策略不会无限暂停、反复唤醒或饿死任务。

## 17. 关键反模式

| 反模式                          | 问题                       | 建议                        |
|:--------------------------------|:---------------------------|:----------------------------|
| 所有 Agent 共享一个全局 Context | Context 膨胀、信息互相污染 | 每个任务独立认知快照        |
| 只按文件订阅                    | 粒度过粗，误报多           | 逐步支持符号和契约          |
| 读取过就认为强依赖              | Read Set 膨胀              | 区分 READ、USED、DEPENDS_ON |
| 每次变更都强制重启              | 频繁打断，吞吐下降         | 分级失效和局部刷新          |
| 只发通知不跟踪确认              | 通知丢失后无人处理         | 持久化失效状态机            |
| 只检查 Write Set                | 漏掉基于旧代码作出的决策   | 检查 Read Set               |
| 只用 LLM 判断影响               | 不稳定、难审计             | 确定性证据优先，LLM 辅助    |
| 把订阅当作写权限                | 认知与权威混淆             | 分离 Interest 与 Authority  |
| 过早建立完整语义图              | 工程成本过高               | 从文件和构建图开始          |
| 以通知数量衡量效果              | 可能奖励噪声               | 衡量有效通知、返工和漏报    |
| 以 Agent 并发数衡量效率         | 忽略协调成本               | 衡量有效任务吞吐量          |

## 18. 端到端示例：跨服拍卖与道具转移

场景：

-   Agent A：开发拍卖结算。
-   Agent B：修改背包道具接口。
-   Agent C：修改跨服协议。
-   Agent D：负责集成验证。

### T0：任务初始化

Agent A 注册任务，记录：

-   `game-server = commit_A`
-   `cross-server = commit_B`
-   `protocol = commit_C`

它声明依赖：

-   `Player::AddItem`
-   `ItemTransferRequest`
-   `ItemTransferContract`
-   `AuctionSettlement`

### T1：Agent B 修改接口

Agent B 将 `Player::AddItem` 改为新的数据结构接口，并提交新版本。Git
产生 Commit 事件，代码索引器识别符号签名变化。

### T2：AIS 计算影响

AIS 发现 Agent A 对旧接口存在强依赖。创建 I3 级失效记录，通知 Agent A
暂停依赖旧接口的后续实现步骤。

### T3：Agent A 重新观察

Agent A 重新读取接口和相关实现，更新 Read Set，并重新评估：

-   道具交付语义是否变化。
-   是否仍然满足幂等性。
-   是否可能重复生成道具。
-   失败补偿路径是否仍然成立。

### T4：Agent C 修改协议

协议版本变化，AIS 再次检查多仓库依赖。Agent A
发现任务版本清单中的协议基线已失效，重新生成候选版本组合。

### T5：集成验证

Agent D 对候选版本清单执行：

-   编译。
-   协议兼容性检查。
-   道具资产守恒测试。
-   重复消息幂等测试。
-   中途宕机恢复测试。

### T6：提交

Commit Authority 检查：

-   所有强依赖失效均已处理。
-   Read Set 基线已重新验证。
-   集成测试通过。
-   任务仍然拥有有效的提交资格。

最后允许合并。

AIS 不负责保证跨服交易正确，但它确保 Agent
不会在自己已经依赖的接口发生变化后，仍然无感知地继续研发。

## 19. 需要进一步研究的问题

以下问题不应在 MVP 阶段假装已经解决：

1.  **隐式语义依赖**：Agent
    没有明确声明、静态分析也无法发现的业务假设，如何识别？
2.  **依赖图不完备**：如何衡量影响分析的召回率，而不是误以为图是完整的？
3.  **变化传播延迟**：Agent 在收到通知前已经执行了不可逆副作用怎么办？
4.  **多仓库因果关系**：不同仓库独立演进时，如何建立可验证的版本组合？
5.  **认知压缩**：Agent 的摘要、Memory
    和历史推理如何与源代码版本建立可追溯联系？
6.  **任务语义漂移**：需求本身发生变化，而代码没有变化时，如何触发认知失效？
7.  **自适应
    AOI**：如何根据任务进展、历史误报和实际依赖动态调整兴趣范围？
8.  **控制器振荡**：多个调度器和 Agent
    因变化通知反复暂停、恢复、重规划时如何避免振荡？
9.  **跨组织边界**：不同团队、不同权限和不同模型的 Agent
    如何安全共享变更事实？
10. **形式化验证**：哪些状态机和提交约束适合用 TLA+ 等工具验证？

## 20. 最终设计原则

1.  **Agent 有自己的认知快照，但研发世界只有可追溯的事实版本。**
2.  **AOI 由任务和依赖决定，而不是由目录边界单独决定。**
3.  **观察、使用、依赖和假设是不同关系，不能混为一谈。**
4.  **变更通知只代表可能失效，不能自动证明 Agent 已经同步。**
5.  **高风险失效必须有明确处理结果，不能依赖 Agent 自我宣称。**
6.  **跨仓库任务需要版本清单，而不是只记录一个分支名。**
7.  **Worktree 负责隔离执行，Git 负责代码历史，AIS 负责认知关系。**
8.  **Interest 不等于 Authority；订阅关系不能授予修改和提交权限。**
9.  **提交前必须检查认知基线，并通过独立验证。**
10. **最终目标不是让所有 Agent 永远同步，而是让每个 Agent
    知道自己何时已经不再了解足够真实的世界。**

> Agent Interest Server 管理的不是 Agent
> 看过哪些文件，而是智能主体与外部世界之间持续变化的认知依赖关系。

这使它成为多 Agent
研发系统中的一层协调基础设施：连接代码变化、主体认知、任务状态和最终提交，同时为后续的动态并发控制提供可观测的数据基础。
