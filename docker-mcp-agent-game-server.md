---
layout: article
title: "用 Docker 和 MCP 给 AI Agent 一台临时游戏服"
description: "两次进服测试都显示 done，为什么只有一次确认进了游戏？结合真实回执，看 Docker 游戏服沙箱如何让多个 Agent 分别借服、应用改动、核对运行版本并验证结果。附可交互的 MCP 示例。"
category: Agent Engineering
weight: 10
published_at: "2026-12-12T23:13:05+08:00"
updated_at: "2026-12-12T23:13:05+08:00"
topic: project-interface
topic_order: 6
---

<style>
.article-header h1 { font-size:clamp(1.72rem,4vw,2.05rem); text-wrap:balance; letter-spacing:-.022em; }
.article-body :is(h2,h3) {line-height:1.45;text-wrap:balance}
.article-body table{margin-bottom:1.3em}
.article-body table :is(th,td):first-child {white-space:nowrap}
.article-body blockquote p:last-child {margin-bottom:.65em}
.article-body blockquote p:first-child {margin-top:.65em}
.article-body figure { margin:1.5em 0; }
.article-body figure img { display:block; width:100%; border-radius:6px; border:1px solid #d5e1e5; cursor:zoom-in; }
.article-body figcaption { font-size:.92rem; color:#52616c; margin-top:.6em; line-height:1.7; }
.article-body .lab:empty {display:none}
.lab {--ink:#132f41;--muted:#536d7c;--green:#00665e;--rust:#a64119}
.lab pre {font:14px/1.6 Consolas,monospace;white-space:pre;overflow-x:auto;padding:13px}
.lab :is(button,select) {cursor:pointer;font:inherit}
.lab :focus-visible {outline:3px solid #ce793a;outline-offset:3px}
.lab .result p,.article-body .lab>p {margin:9px 0 0}
.lab .picks button {line-height:1.45}
.lab{padding:21px 22px;border:1px solid #cddcde;background:#f4f8f8;border-radius:7px;font-size:15px;margin:20px 0 24px;line-height:1.6}
.lab b{color:var(--ink)}
.lab .bar,.lab .pair,.lab .fields{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap}
.lab .picks{display:flex;gap:5px;flex-wrap:wrap}
.lab .picks button{padding:6px 12px;border:1px solid #bdcfd1;background:white;color:var(--green);border-radius:5px;font-weight:600;font-size:14px}
.lab .picks button[aria-pressed=true]{background:var(--green);border-color:var(--green);color:white}
.lab .picks button:hover{box-shadow:0 0 0 2px #abc6c3}
.lab .result{border-top:1px solid #ccdbdc;margin-top:15px;padding-top:14px}
.lab p{margin-top:9px}
.lab small{font-size:13px;display:block;color:var(--muted);margin-top:8px}
.lab pre{font-size:14px;line-height:1.5;margin:14px 0 0;background:white}
.lab .pair>div{flex:1;min-width:150px}
.lab .pair>div>span{display:block;font-size:13px;color:var(--muted)}
.lab .pair .pass b{color:var(--green)}
.lab .pair .fail b{color:var(--rust)}
.lab .receipts{margin-top:13px}
.lab .receipts summary{color:var(--green);cursor:pointer}
.lab .receipts pre{max-height:350px}
.lab .fields{margin:11px 0}
.lab .fields label{display:flex;flex:1;align-items:center;flex-wrap:wrap;gap:9px}
.lab .fields select{font-size:14px;background:white;border:1px solid #bdced2;border-radius:5px;padding:7px 9px;min-width:148px}
@media(max-width:620px) {
  .article-body .lab {padding:14px 12px}
  .lab .picks button {font-size:13px;padding:6px 8px}
  .lab .pair>div {min-width:110px}
  .lab .fields label {flex:auto;justify-content:space-between}
  .lab pre {font-size:12px}
  .article-body table :is(th,td):first-child {white-space:normal;min-width:58px}
}
@media print { .lab,.article-downloads{display:none} .article-body figure{break-inside:avoid} }
</style>

*从两份只差 7 毫秒的回执说起*

我在游戏服沙箱的归档里翻到两次进服测试。一次用了 **3,678 毫秒**，另一次用了 **3,685 毫秒**。两边都等到了服务就绪，负责测试的后台任务也都返回了 `done`。

如果让 AI Agent 读到这里就写测试结论，它很可能会交出两份“验证通过”。可第一份记录停在了选角，只有第二份确认角色进入了游戏。

<p class="article-downloads"><a href="/assets/docker-mcp-agent-game-server/article.pdf">阅读 7 页 PDF</a>　·　<a href="/assets/docker-mcp-agent-game-server/offline.html" download="Docker-MCP-游戏服实战.html">下载离线交互版</a>　·　<a href="/assets/docker-mcp-agent-game-server/sandbox-receipts.zip" download>下载回执与检查脚本</a></p>

<figure>
  <a href="/assets/docker-mcp-agent-game-server/01-smoke.svg" title="查看原图"><img alt="两份真实进服回执的阶段对照" width="960" height="310" fetchpriority="high" decoding="async" src="/assets/docker-mcp-agent-game-server/01-smoke.svg"></a>
  <figcaption><strong>图 1</strong>　11 月 21 日不同租约的两份冒烟回执。第一份缺少进服成功记录，单凭回执无法断定失败原因。</figcaption>
</figure>

<div class="lab" id="smoke"></div>

## 同一个“完成”，回答了两个问题

再往下读一层就清楚了。`state` 记录后台任务有没有正常返回。`result.success` 记录协议客户端有没有进服。一次测试完全可以正常执行完，并且把失败如实交回来。那 7 毫秒的差距几乎没有诊断价值，真正有用的是最后一条记录。

我想把这种判断交给 Agent。它接到的任务可能只有一句话，比如“改完聊天检查，起一套服，确认消息还能发出去”。要兑现这句话，它得知道自己能用哪套服、服里装的是哪版改动、刚才的回包又属于哪次启动。

这就是我们做 **Sandbox Workbench** 的起点。部署机通过 WSL2 和 Docker 运行 Linux 游戏服。人可以在网页里看实例和日志，Agent 通过 MCP（模型上下文协议）调用工作台提供的工具，申请环境、应用改动、启动进程，再把测试结果带回来。

## 两个 Agent 同时要一台服

设想两位同事分别让 Agent 查聊天和组队。两边都在改 Lua，都要重启服务。共用一套测试服时，聊天刚改完、测试角色刚上线，组队那边重启了进程。即使稍后收到正确回包，你还得先问一句，刚才究竟跑了谁的脚本？

Docker 能给两个进程各自的文件系统和网络环境。游戏服还有一项资源必须单独分配。我们用 `GroupID` 区分测试区组。两个容器如果仍指向同一个区组，测试角色和业务数据就可能互相影响。

<figure>
  <a href="/assets/docker-mcp-agent-game-server/02-leases.svg" title="查看原图"><img alt="两个 Agent 通过工作台分别租用两套游戏服" width="960" height="432" loading="lazy" decoding="async" src="/assets/docker-mcp-agent-game-server/02-leases.svg"></a>
  <figcaption><strong>图 2</strong>　工作台的资源分配示意。A、B 代表两条独立任务。两个区组可以连接同一套远程测试库，隔离范围取决于业务怎样使用区组。</figcaption>
</figure>

### 哪些事由人准备，哪些事交给 Agent？

搭环境的人先在部署机上构建镜像，登记测试区组，配置专用角色。镜像里已经有一份能运行的产品和服务端程序。Agent 可以从这份基线开始，只带上当前任务的改动，省掉每次从头装环境的步骤。

Agent 先调用 `catalog` 看镜像和空闲区组。如果计划做自动登录，还要看哪些区组配过测试角色。取 `free_groups` 和 `smoke_groups` 的交集，能少一次“服开好了，却没有角色可用”的往返。

调用 `lease_acquire` 后，工作台在分配锁内挑一个空闲区组，预留本机 Portal、Login、Game 三个入口，记下镜像 ID。Agent 妥善保存租约 ID 和凭据。同一租约一次只处理一个后台操作，两个任务要同时迭代就各借一份。

> 容器数量和可并行验证的区组数是两笔账。即使机器还能跑十个容器，只剩一个可用区组时，这套池子就只能再借出一份。租约到期或归还，也不会清空远程数据库。

## 四次应用，为什么只有三次启动？

11 月 24 日的一份租约，先后准备过四个版本。我把每次成功应用的结果按顺序记成 G1 到 G4，再找出真正启动过的进程。先看图里最后一行，G2 没有对应的启动记录。

<figure>
  <a href="/assets/docker-mcp-agent-game-server/03-generations.svg" title="查看原图"><img alt="一份租约中的四次版本准备与三次启动" width="960" height="387" loading="lazy" decoding="async" src="/assets/docker-mcp-agent-game-server/03-generations.svg"></a>
  <figcaption><strong>图 3</strong>　依据同一租约的后台任务与版本清单整理。G 表示一份已准备的内容，R 表示一次运行，B 表示一份编译产物。应用耗时取任务起止时间，精度为秒。</figcaption>
</figure>

<div class="lab" id="versions"></div>

G2 的应用任务运行了 33 分 20 秒，C++ 编译成功，留下了可执行文件 B1。可下一条启动记录指向 G3。**这份归档能证明 G2 构建成功，却没有证据表明 G2 在这份租约里运行过。**

再看 G3 和 G4。两份清单都列着 2 个产品文件和 23 个 C++ 文件。逐个核对后，只有一份 Lua 的内容摘要变了。两版的 C++ 指纹相同，实际使用的 Build ID 也相同。工作台在 G4 复用 B2，应用任务只花了 3 秒。

### 一次改动要留住三个编号

`lease_id` 找到借来的环境。`generation_id` 标明本轮选用的文件和可执行程序。`run_id` 区分进程每一次实际启动。只看 Build ID 会把 G3 和 G4 当成同一版，只看版本号则分不清同一版重启前后的日志。

最实用的一步，是把 `lease_apply` 后台任务返回的 `result.id` 保存下来。启动后，再比对 `lease_status` 里的 `serverd.generation_id`。两个值对不上，就先查实例选中了什么，别急着拿回包评价这次改动。

> 这里的 3 秒只覆盖应用任务。G4 后续的启动任务又用了 43 秒才返回就绪。几次应用的改动内容不同，这组数字不能用来推算通用的加速倍数。

## 只改一行 Lua，应该上传哪些文件？

工作台要先约定一个参照物。产品仓库里有脚本、配置和资源，C++ 仓库里有服务端源码。做基线镜像时，两边分别记录固定的 SVN 版本。Agent 的增量工作区绑定镜像 ID，按需取文件，保留一份未编辑的原件。上传前再核对工作区和租约的镜像是否一致。

现在假设我们修一个聊天问题。第一轮同时改了 `chat.lua` 和 `words.lua`。第二轮只编辑了 `chat.lua` 的一行，仍想保留第一轮的词表修改。第二轮的压缩包里该放几个文件？

**两个都要放。** 每一版的产品文件都从镜像基线重新组装。只传今天碰过的 `chat.lua`，上一轮的 `words.lua` 就会恢复成镜像里的内容。

```json
{
  "product": [
    {"op": "put", "path": "data/script/chat.lua"},
    {"op": "put", "path": "data/script/words.lua"}
  ]
}
```

这是一个手写的 MCP 上传清单示例。把它存为 ZIP 根目录的 `manifest.json`，两个文件放在 `product/data/script/` 下。若要在运行目录里移除原有词表，就明确写 `delete`。从清单中拿掉覆盖项，会让镜像原件重新出现。

<div class="lab" id="manifest"></div>

### C++ 清单留空会怎样？

| 上传清单里的写法 | 本轮选择的可执行程序 |
| --- | --- |
| 省略 `cpp` | 沿用上一份已准备的程序，首次使用镜像原版 |
| `"cpp": []` | 明确切回镜像原版 |
| `cpp` 列出改动文件 | 核对有效改动与指纹，按需编译或复用已有产物 |

日常可以让 `agent_workspace.py` 对照原件打包。它会同时生成 `product` 和 `cpp` 两个数组。手写清单时，尤其要留意空数组和省略字段的区别。

> 工作台先在独立目录组装候选版本。待命容器存在时，还会让容器内的管理进程校验这份内容。成功后才更新 `prepared`。如果应用失败，前一份准备好的版本仍在。

## 同一版重启，旧日志还能证明就绪吗？

11 月 25 日的另一份租约只准备了一个版本，却启动了两次。按下面的截图从下往上读。第一次在 09:44:30 就绪，09:45:47 停止。大约一秒后，同一版又启动了。

<figure>
  <a href="/assets/docker-mcp-agent-game-server/04-trace.png" title="查看原图"><img alt="工作台 Trace 日志中同一版的两次启动" width="1060" height="670" loading="lazy" decoding="async" src="/assets/docker-mcp-agent-game-server/04-trace.png"></a>
  <figcaption><strong>图 4</strong>　工作台原有 Trace 组件回放脱敏归档的截图，最新事件在上。这里的 G1、R1 和 R2 只在本次租约内编号。时间为 UTC+8。</figcaption>
</figure>

<div class="lab" id="trace"></div>

如果第二次启动时在整份日志里搜索 `GameCenter ready`，马上就能找到第一次留下的那一行。可 R2 真正就绪是在 09:46:21。用旧日志判断，会把客户端提前约半分钟送进一台还没准备好的服。

### 把就绪信号绑到本轮进程

新租约可以用 `lease_container_start` 先启动 Docker 容器，让管理进程待命。此时 `container.state` 已经是 `running`，游戏进程 `serverd` 仍处于 `stopped`。启动游戏时，管理进程为本轮创建独立运行目录和日志文件。

工作台核对运行批次、进程状态、本轮的就绪日志，以及 Login 和 Game 两个端口的监听状态。再读 `lease_status` 时，只有当前进程仍在运行，且运行编号与通过检查的批次一致，`serverd.ready` 才为真。要看启动卡在哪一步，可以用 `lease_logs` 读本轮服务日志。

下一轮只要用 `lease_stop` 停游戏进程，就能在同一个容器里重新应用改动、启动服务。网页上的 Trace 日志和 Agent 读取的 `lease_trace` 都能顺着批次查到这段历史。

## 断线以后，先找回刚才那次操作

回到那次耗时 33 分钟的应用。假设 Agent 发出请求，连接就在回执返回前断了。它看不见任务号，也不知道服务端有没有开始编译。重新提一遍，可能白等一轮。什么都不做，又可能把一次根本没送达的请求当成进行中。

对于 `lease_apply` 这类支持重试的后台操作，Agent 可以在发送前保存一个 `request_id`。断线后，在同一租约里用相同编号和相同参数重发，服务端会查找原任务。拿到 `job_id` 后，继续查询 `job_status`。

如果状态已经是 `interrupted`，先对照实例的实际状态。相同请求号仍指向旧任务，确实要重做时再换新号。租约申请本身没有这个参数。

### 新进程已经跑了，旧崩溃怎么办？

<figure>
  <a href="/assets/docker-mcp-agent-game-server/05-diagnostics.svg" title="查看原图"><img alt="服务已经换版，两次崩溃诊断仍对准旧批次" width="960" height="247" loading="lazy" decoding="async" src="/assets/docker-mcp-agent-game-server/05-diagnostics.svg"></a>
  <figcaption><strong>图 5</strong>　11 月 23 日的后台任务完成时间。第二份诊断回执的运行编号、版本编号与第一份相同。中间启动成功的是另一版。图中间距不表示耗时。</figcaption>
</figure>

这份归档里，第一次诊断给出退出码 −6。新版本就绪一秒后，第二次诊断仍然找回了旧批次。排查时可以把旧 `run_id` 交给 `lease_diagnostics`，用崩溃那一轮的二进制和镜像库看堆栈。仅凭退出码还无法判断具体是哪行代码出了问题。

### 回到可用版本，还是结束这次任务？

要继续查问题，可以用 `lease_rollback` 选回此前就绪过的版本，再跑一次业务检查。远程租约默认有效期为两小时，长任务可以用 `lease_renew` 续期。

要结束任务，就调用 `lease_release` 并等待它完成。工作台归还区组和端口，清理租约容器及临时构建缓存，把清单、日志和已收集的诊断资料留在归档里。

> 版本回退只改变要运行的程序和文件。已经发出的消息、消耗的次数、写进测试库的角色状态，都要按业务自己的规则处理。

## 怎样才算把任务交给了 Agent？

我现在更愿意把“帮我测一下聊天”写成下面这段话。这里的频道和轮次沿用上一篇的实测场景，步骤可以换成组队、交易或其他玩法。

> 借一套有测试角色的服，应用本轮改动。确认运行的是这版，再验证角色能进游戏。用同一个角色在三个频道各发五条带轮次标记的消息，逐条核对本人回包。记录没收到或重复的消息。最后归还环境，给出版本、运行批次和验证结果。

### 从工具回执到验收结论

| 环节 | 应该留下的依据 |
| --- | --- |
| 借服 | `catalog` 选基线和区组，`lease_acquire` 返回租约 ID |
| 准备 | 上传得到 `upload_id`，`lease_apply` 完成后记录版本 ID |
| 启动 | `lease_start` 后查 `lease_status`，核对实际版本、运行批次和就绪状态 |
| 进服 | `lease_smoke_test` 的结果为真，阶段里出现 `enter_game` |
| 聊天 | 另用协议客户端发消息，匹配角色、频道、正文与链接，检查重复或漏收 |
| 收尾 | 保存必要回执，等待 `lease_release` 完成，记录归档位置 |

冒烟客户端会核对 Login 返回的 Game 地址是否属于当前租约。它确认进服后就断开，聊天用例还要单独登录并发送消息。运行测试前后各核对一次批次，也能发现测试中途发生的重启。

[之前实测的 15 条聊天消息](/linux-perf-lua-chat-flamegraph.html)全部收到了匹配的本人回包。这组结论来自本机普通实例上的协议客户端和性能采集。远程租约的进服冒烟只走到登录验证，其他玩家能否收到消息还要再找一个收件角色。

### 试着只读一次回执

随文示例保留了开头两份脱敏记录。在[离线示例包](/assets/docker-mcp-agent-game-server/sandbox-receipts.zip)的 `example` 目录执行 `python check_smoke.py`，就能看到两次不同的判断。读者不需要安装 Docker 或连接测试服。

[查看示例说明](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/docker-mcp-agent-game-server/example/README.md)　[未确认进服的回执](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/docker-mcp-agent-game-server/example/selection.json)　[确认进服的回执](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/docker-mcp-agent-game-server/example/entered.json)　[检查脚本](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/docker-mcp-agent-game-server/example/check_smoke.py)

如果只拿到开头那份失败回执，我会这样写结论。**“本轮已走到选角，尚未确认进服。聊天功能仍待验证。”** 这两句能让接手的人直接去查登录过程，省掉一轮对聊天代码的排查。

> 资料来源为 2026 年 11 月 21 日至 25 日的独立租约记录、Sandbox Workbench 实现与 12 月 12 日的聊天实验。各案例按原记录分开叙述，示例文件名与编号已替换。

<script src="/assets/docker-mcp-agent-game-server/labs.js" defer></script>
