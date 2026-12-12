---
layout: article
title: "15 条聊天消息，为什么近半 CPU 样本都在 Lua GC？"
description: "用 Linux perf 和 Lua 火焰图追踪游戏服务端的 15 条聊天消息。从 C++ 调用栈找到 Lua 函数，再用空闲对照判断垃圾回收开销。附实测截图与交互报告。"
category: 游戏开发
weight: 9
published_at: "2026-12-12T18:32:00+08:00"
updated_at: "2026-12-12T18:32:00+08:00"
topic: game-server-performance
topic_order: 1
---

<style>
.article-header h1 { font-size: clamp(1.8rem, 4vw, 2rem); text-wrap: balance; letter-spacing: -.02em; }
.article-body table { margin-bottom: 1.3em; font-variant-numeric: tabular-nums; }
.article-body :is(th, td) { white-space: nowrap; }
</style>

*在 Linux 服务端沙箱里，用 perf 和 Lua 火焰图追踪一次聊天请求*

在世界、坊间和衡道书各发 5 条消息，服务端最显眼的开销却出现在 Lua 垃圾回收（GC）上。发言期间，**47.11%** 的原生 CPU 样本经过 `lua_gc`。如果据此去改聊天代码，很可能找错了地方。

[下载 7 页 PDF](/assets/linux-perf-lua-chat-flamegraph/article.pdf) · [CPU 火焰图](/assets/linux-perf-lua-chat-flamegraph/cpu.html) · [Game Lua](/assets/linux-perf-lua-chat-flamegraph/game.html) · [Center Lua](/assets/linux-perf-lua-chat-flamegraph/center.html)

<figure style="margin:1.5em 0">
  <a href="/assets/linux-perf-lua-chat-flamegraph/01-cpu.png" title="查看原图"><img src="/assets/linux-perf-lua-chat-flamegraph/01-cpu.png" alt="服务端全进程 CPU 火焰图，Lua 垃圾回收路径占 41.06%" width="1423" height="1003" fetchpriority="high" decoding="async" style="display:block;width:100%;height:auto;border:1px solid #dce3eb;border-radius:6px"></a>
  <figcaption style="margin-top:.6em;line-height:1.65;color:#52616c;font-size:.92em"><strong>图 1</strong>　原生 CPU 总图。从左下方的 <code>GameService::Update</code> 向上读，通往 <code>lua_gc</code> 的分支占全部样本的 41.06%。 <a href="/assets/linux-perf-lua-chat-flamegraph/cpu.html#stack-section">查看全进程火焰图 →</a></figcaption>
</figure>

## 角色不发言时，GC 占比是多少？

我们让同一个角色保持在线，采集设置不变，单独记录不发言的 30 秒。空闲时，11,883 个样本里有 5,755 个经过 `lua_gc`，占 **48.43%**。发言的 30 秒里，12,147 个样本中有 5,723 个经过它。

图中的 41.06% 和全文的 47.11% 并不矛盾。前者只算从 `ScriptMgr::Update` 进入回收器的 4,987 个样本，后者合并了进程中所有经过 `lua_gc` 的路径，每个样本只算一次。

**要判断聊天本身花了多少 CPU，得先找到这 15 条消息实际经过的函数。**

## 先确认 15 条消息都走完了流程

原用例每隔 3 秒发一轮纯文本。照这个节奏跑，客户端可以发出 15 个包，服务端却可能在冷却检查时就返回。这个版本的世界频道冷却 30 秒，坊间 1 秒，衡道书 15 秒，衡道书还要求附上有效链接。

这次用 Client Workbench 协议客户端登录 Linux Docker 沙箱。一个 60 级角色每轮在三个频道各说一句，轮间至少 33 秒。衡道书附上角色自己的资料链接，短文里保留轮次标记。

| 频道 | 消息格式 | 本人回包 | 延迟中位数 |
| --- | --- | ---: | ---: |
| 世界 | 纯文本 | 5 / 5 | 126.0 ms |
| 坊间 | 纯文本 | 5 / 5 | 141.7 ms |
| 衡道书 | 短文加本人资料链接 | 5 / 5 | 109.3 ms |

客户端发送后，逐条核对回包里的区组、角色、频道、正文和链接类型。15 条全部匹配，重复为 0。世界和衡道书的剩余发言次数也各减少了 5 次。

<figure style="margin:1.5em 0">
  <a href="/assets/linux-perf-lua-chat-flamegraph/06-workbench.png" title="查看原图"><img src="/assets/linux-perf-lua-chat-flamegraph/06-workbench.png" alt="沙箱工作台性能分析面板和对比基准选择" width="1423" height="1003" loading="lazy" decoding="async" style="display:block;width:100%;height:auto;aspect-ratio:2.23;object-fit:cover;border:1px solid #dce3eb;border-radius:6px"></a>
  <figcaption style="margin-top:.6em;line-height:1.65;color:#52616c;font-size:.92em"><strong>图 2</strong>　工作台的「性能分析」页。上方设置单次采样时长，下方选择同一服务的两份 30 秒合并记录。</figcaption>
</figure>

### 把发言和空闲分开采

每轮先采 6 秒在线空闲，再用另一个 6 秒窗口覆盖三次发言。脚本确认 perf、Game Lua、Center Lua 都已启动才发包。5 轮汇总后，两组各 30 秒，所有发送和本人回包都在三个采集器的重叠时段内。

> 工作台页面适合单项短采。本次用本地脚本同步启动三路采集，再按调用路径合并。图上的 30 秒由五段拼成，段与段之间有间隔。

## 放大 C++ 分支，先看分母

在总图中搜索 `FilterChatRequest`，点开其中一条命中的路径。自下向上，在线过滤器把请求交给 `ChatManagerGS::ProcessChat`，再进入 `FamilyChat::CanChat`。往上已经能看到 Lua 的调用入口。

<figure style="margin:1.5em 0">
  <a href="/assets/linux-perf-lua-chat-flamegraph/02-cpu-chat.png" title="查看原图"><img src="/assets/linux-perf-lua-chat-flamegraph/02-cpu-chat.png" alt="C++ 聊天请求分支，FamilyChat::CanChat 命中 14 个样本" width="1423" height="1003" loading="lazy" decoding="async" style="display:block;width:100%;height:auto;border:1px solid #dce3eb;border-radius:6px"></a>
  <figcaption style="margin-top:.6em;line-height:1.65;color:#52616c;font-size:.92em"><strong>图 3</strong>　同一份 perf 记录中的一条聊天分支。左上角显示放大的范围是 21 个样本。图中的 66.67% 指这条分支的 14 / 21，换成全部 12,147 个样本，只有约 0.12%。 <a href="/assets/linux-perf-lua-chat-flamegraph/cpu.html#chat">放大这 21 个样本 →</a></figcaption>
</figure>

### 一条调用链上的数字不能相加

perf 按设定的 CPU 时间间隔采样，记录线程当时执行到了哪里。把调用栈相同的部分合并，就有了火焰图。色块越宽，经过这条路径的样本越多。下层调用上层，横向位置不表示时间先后。

一个样本可以同时经过过滤、消息处理和发言检查。把三个函数的样本数直接相加，就会把同一次采样算三遍。

把 Game 的请求处理、发言检查和 Center 的转发路径合起来去重，发言组命中 **34 个样本，占 0.28%**，空闲组命中 0 个。这里只统计明确的请求路径，排除了名称里带 Chat 的周期更新函数。

> 34 个样本中有 11 个还经过了 Lua 调用钩子或内存分配跟踪。这些样本足以定位调用路径，但不足以比较 C++ 子函数之间几微秒的耗时差异。

## 从 lua_pcallk 追到具体的 Lua 函数

原生栈把我们带到 `lua_pcallk`。要知道它调用了哪段脚本，可以在同一窗口的 Game Lua 报告里搜索 `CheckCanChat`。采集器跟踪主 Lua 线程的调用和返回，用线程 CPU 时钟给各层函数计时。

<figure style="margin:1.5em 0">
  <a href="/assets/linux-perf-lua-chat-flamegraph/03-game-lua.png" title="查看原图"><img src="/assets/linux-perf-lua-chat-flamegraph/03-game-lua.png" alt="Game Lua 火焰图，Chat:CheckCanChat 占已跟踪函数时间的 50.69%" width="1423" height="1003" loading="lazy" decoding="async" style="display:block;width:100%;height:auto;border:1px solid #dce3eb;border-radius:6px"></a>
  <figcaption style="margin-top:.6em;line-height:1.65;color:#52616c;font-size:.92em"><strong>图 4</strong>　左下方的 <code>Chat:CheckCanChat</code> 定义在 <code>chat_gs.lua</code> 第 94 行。它占本窗口已跟踪 Game Lua 函数时间的 50.69%。右侧的定时器是另一条调用路径。 <a href="/assets/linux-perf-lua-chat-flamegraph/game.html#stack-section">查看 Game Lua 火焰图 →</a></figcaption>
</figure>

这个窗口内跟踪到的 Game Lua 函数合计约 1.71 ms。发言检查执行 15 次，自身用了 0.2083 ms，带上它调用的函数共 0.8665 ms，平均每条约 **57.8 μs**。图中的 50.69% 只在这 1.71 ms 内计算。

| Game Lua 函数 | 次数 | 自身耗时 | 含子调用 |
| --- | ---: | ---: | ---: |
| Chat:CheckCanChat | 15 | 0.2083 ms | 0.8665 ms |
| FamilyEvent:OnEvent | 15 | 0.0313 ms | 0.2150 ms |
| CheckHengDaoMessage | 15 | 0.1089 ms | 0.1303 ms |
| _GetChatRemainCount | 15 | 0.0576 ms | 0.0894 ms |

> 后面三行都已计入第一行。由 C++ 调入的两个 Lua 入口在原始栈里没有函数名，汇总时按本次镜像的脚本文件与定义行核对并补名。

## 发了 5 条坊间消息，为什么只取了一次新名字？

坊间消息还有一段逻辑发生在 Center。切换到它的 Lua 火焰图，右侧有一条不太显眼的分支。把指针移过去，能读到完整的函数名 `Chat:GetAnonymityNameId`，位置是 `chat_gc.lua` 第 106 行。

<figure style="margin:1.5em 0">
  <a href="/assets/linux-perf-lua-chat-flamegraph/04-center-lua.png" title="查看原图"><img src="/assets/linux-perf-lua-chat-flamegraph/04-center-lua.png" alt="Center Lua 火焰图，Chat:GetAnonymityNameId 共调用 5 次" width="1423" height="1003" loading="lazy" decoding="async" style="display:block;width:100%;height:auto;border:1px solid #dce3eb;border-radius:6px"></a>
  <figcaption style="margin-top:.6em;line-height:1.65;color:#52616c;font-size:.92em"><strong>图 5</strong>　Center Lua 的匿名名称查询执行 5 次，含子调用合计 0.0212 ms。图中最大的色块属于另一段定时逻辑。这里按 Center 自己的函数时间计算占比。 <a href="/assets/linux-perf-lua-chat-flamegraph/center.html#stack-section">查看 Center Lua 火焰图 →</a></figcaption>
</figure>

### 五次查询，一次生成

按轮次拆开原始记录，第一轮调用了 `_RandomAnonymityNameId`，后四轮都没有。对应源码先按角色 ID 查缓存，名字仍在有效期内就直接返回。五次查询和一次取新名，正好对应这条分支。

### 另一个看似反常的数字

只有 5 条衡道书消息，为什么 Game 的 `CheckHengDaoMessage` 却执行了 15 次？翻到 `chat_def.lua` 第 76 行就能看到，所有频道先经过这个函数，其他频道在第一步直接放行。继续进入表情检查的恰好是 5 次。

**调用次数和预期不符时，先看函数在哪里提前返回、在哪里读取缓存。光看函数名，很容易猜错它做了多少工作。**

## 那条宽大的 GC 分支，值得优化吗？

在 `ScriptMgr.cpp` 第 125 行，Game 的更新循环会主动推进 Lua 增量回收。每次更新给它约 1 ms 的软预算，回收周期结束可以提前退出。即使角色静止，更新循环仍在运行。

<figure style="margin:1.5em 0">
  <a href="/assets/linux-perf-lua-chat-flamegraph/05-game-gc.png" title="查看原图"><img src="/assets/linux-perf-lua-chat-flamegraph/05-game-gc.png" alt="Game Lua 堆大小和显式 GC 时间线" width="1423" height="1003" loading="lazy" decoding="async" style="display:block;width:100%;height:auto;border:1px solid #dce3eb;border-radius:6px"></a>
  <figcaption style="margin-top:.6em;line-height:1.65;color:#52616c;font-size:.92em"><strong>图 6</strong>　Game 的显式 GC 时间线。每根柱子汇总 250 ms 内多次回收的 CPU 时间。图中单次最长约 0.294 ms，柱高不能当作一次停顿的时长。 <a href="/assets/linux-perf-lua-chat-flamegraph/game.html#gc-section">查看 GC 时间线 →</a></figcaption>
</figure>

发言组的 Game 显式 GC 共用 **539.42 ms**，空闲组为 **538.46 ms**，30 秒内相差约 0.96 ms。两组的原生采样比例和实际计时指向同一个结论。**这次低负载测试没有显示聊天让 GC 明显变重。**

客户端观察到的本人回包延迟中位数为 132.84 ms，里面还包括网络、调度、转发和客户端轮询。要解释这段等待，下一步应该给同一条消息的收包、转发和回包分别打时间戳。单个 Lua 函数平均 57.8 μs 的 CPU 耗时无法回答这个问题。

> 本次只验证单角色协议客户端的本人回包。其他角色收件、跨服转发、Unity 画面和多人并发容量仍需另测。

## 在自己的沙箱里复现一次

### 先让原生调用栈可读

这次使用的沙箱工作台提供了性能版编译开关。打开开关，重新构建镜像。在「运行配置」中选择新镜像，确认实际运行的是这份 `serverd`，等待 Game、Center 就绪并开放登录。仅看 Docker 容器处于运行状态还不够。

```text
-O2 -g -fno-omit-frame-pointer -fasynchronous-unwind-tables
```

`-O2` 启用二级优化，`-g` 生成调试信息，后两项分别保留帧指针和异步栈展开信息。性能版还定义了 `NDEBUG`，关闭了游戏的调试内存跟踪。优化后的程序也能采样，但函数内联或缺少符号可能让个别调用层级看不见。

### 从一个短窗口开始

1. 在「实例」选择本机测试服，点「CPU 采样 10 秒」，采样期间触发目标操作。打开「性能分析」里的记录，先看进程总图，再搜请求入口并点击色块。

2. 在同一页面选择「Lua · 函数、分配与 GC」，先选 Game，采 3 至 10 秒。若业务还要经过 Center，再查看 Center 的记录。单独操作页面得到的是不同窗口，精确对齐要像本次一样同步采集。

3. 保留相同版本、角色和采样时长，再采一组不触发业务的对照。选择同类型、同服务的基准后点「查看对比」。核对调用次数、绝对耗时和回包，再决定要改哪段代码。

### 这次采样的两个特殊之处

工作台常规 CPU 采样为 99 Hz。本次为捕捉短请求，单独使用 `cpu-clock:u`，周期为 100 μs 用户态 CPU 时间，使用 8 KiB 的 DWARF 栈回溯。发言组和空闲组使用相同配置，均无丢样。Lua 钩子会增加开销，协程内部没有展开。

随附的 AI 库按 176 字节的 `behaviac::Agent` 布局编译。最初关闭全局调试宏后，主程序得到 120 字节，创建 NPC 时崩溃。修复只在相关第三方头文件范围内恢复兼容宏，重新测得 176 字节后才进行本文测试。

> 实测资料　2026 年 12 月 12 日，Linux Docker 服务端沙箱。依据为客户端逐条回包、五对采样窗口和对应版本源码。

## 随文资料

点击截图可看原图。交互报告支持搜索函数、点击色块放大、切换指标和查看空闲对照。公开版对无关的函数名做了匿名处理，样本数和计时均保留实测值。

[下载 7 页 PDF](/assets/linux-perf-lua-chat-flamegraph/article.pdf) · [CPU 火焰图](/assets/linux-perf-lua-chat-flamegraph/cpu.html) · [Game Lua](/assets/linux-perf-lua-chat-flamegraph/game.html) · [Center Lua](/assets/linux-perf-lua-chat-flamegraph/center.html)
