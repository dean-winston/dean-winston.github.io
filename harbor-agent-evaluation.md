---
layout: article
title: "Harbor 如何评测 AI 编程智能体"
description: "用一道游戏领奖题拆解 Harbor 的沙箱、任务调度和自动判分，看看如何把团队已有的回归测试变成可复用的 Agent 评测题库。"
category: Agent Engineering
weight: 8
published_at: "2026-12-12T18:22:42+08:00"
updated_at: "2026-12-12T18:22:42+08:00"
topic: project-interface
topic_order: 5
---

*从一道自选题，理解环境隔离、自动判分和团队题库的搭建*

研发团队给编程智能体补了一份项目指南，写明怎么编译、去哪里找配置、改完要跑哪些测试。过了一周，有人说它修问题快了很多，也有人觉得它只是更会写总结了。怎么判断这份指南值不值得保留？

可以找回过去十张已经修好的缺陷单，分别还原到修复前的版本。让同一个智能体在有指南和没有指南的情况下各做一遍，每次从干净的环境开始，最后都跑当时用来验收修复的测试。这样就能逐题回答，哪些问题以前修不好、现在修好了，哪些反而退步了，时间又花在了哪里。

这正是 [Harbor](https://github.com/harbor-framework/harbor) 适合做的事。它是一套开源的智能体评测框架，负责把题目、作答程序、运行环境和验收脚本组织起来，批量执行并记录结果。**团队决定怎样才算把事情做对，Harbor 负责让每次作答都接受约定的检查。**

## 一、模型、Agent、题库和 Harbor 各做什么

假设我们要评测一道游戏研发题。活动规定 20 点整结束，玩家却能在 20:00:00 领到奖励。我们希望 AI 找到原因，改好代码，并保证开始时刻仍能正常领取。

| 角色 | 在这道题里负责什么 |
| --- | --- |
| 模型（Model） | 根据题面、代码和命令输出，决定下一步查什么、怎么改 |
| 智能体（Agent） | 例如 Codex CLI，负责把上下文交给模型，执行读文件、编辑和运行测试等操作 |
| 题目（Task） | 把需求、修复前的代码、运行条件和验收规则放在一起 |
| 沙箱（Sandbox） | 给本次作答提供独立工作区，允许智能体在里面修改文件、执行命令 |
| 判分器（Verifier） | 加载修改后的程序，在指定时刻调用领奖函数，检查实际返回值并给分 |
| Harbor | 选择题目和 Agent，准备沙箱，控制并发与超时，调用判分器并保存记录 |

把多道题放到一起，就有了题库（Dataset）。Terminal-Bench 是现成的公开题库，团队自己整理的十张缺陷单也可以组成一个本地题库。Harbor 能运行两者。使用私有题目时，可以直接指定本地目录，无需先发布到公共平台。

这几层可以分别替换。想知道项目指南有没有用，就固定模型、Agent 版本和题目，只改指南。想比较两个模型，就尽量固定 Agent、工具权限、时间预算和验收脚本。若同时修改了这些条件，结果描述的就是两套完整配置在这批题上的表现。

## 二、执行一条命令后，Harbor 做了什么

Harbor 把一个 Agent 对一道题的一次尝试称为 **Trial**，把一批尝试称为 **Job**。例如十道题、两套配置，每套配置每题各跑三次，计划中就有 60 次尝试。若并发上限设为 4，最多同时进行 4 次，其余排队。

以本文采用独立判分的领奖题为例，一次尝试会经历下面的过程。

```text
读取题面和配置
      ↓
按指定版本准备沙箱，放入有缺陷的程序
      ↓
Agent 阅读题目、修改文件、运行自己的检查
      ↓
收集约定的交付物，例如 /app/reward.py
      ↓
判分器运行验收用例，写入分数和失败明细
      ↓
保存这次尝试的结果，回收沙箱，汇总到批次
```

这里有两次性质不同的测试。作答时，Agent 可以自己运行测试，根据错误继续修改。交卷后，出题人提供的判分器再执行一次验收。即使 Agent 最后一句写着“已修复，全部通过”，最终分数仍取决于判分器实际检查到了什么。

### 是不是整套系统都要跑在 Linux 下？

不必把整套系统搬到 Linux。部署前，先分清**谁负责调度、代码在哪里执行、模型在哪里推理**。这三件事可以由不同的机器或进程承担。

我们在 Windows 开发机上跑通公开题时，使用了下面的部署方式。

```text
Windows 开发机
├── PowerShell 启动脚本
├── WSL2 / Ubuntu 中的 Harbor，读取本地题库并管理评测批次
└── Docker Desktop 的 Linux 容器
    ├── 题目环境，包括工具链、初始代码和数据
    └── Codex CLI ── 经本机转发 ──→ 远程模型服务
```

这套部署中，编译、改文件、执行命令和运行测试都发生在 Linux 容器里。Windows 负责启动和接入已有服务，远程模型负责推理。容器里没有部署模型权重，也不需要把日常开发目录直接交给 Agent。

[Harbor 支持本地 Docker 和远程沙箱](https://docs.harborframework.com/sandboxes/pre-integrated-sandboxes)，也允许团队接入自己的执行环境。接入时，要让 Harbor 能够启动和回收环境、执行命令、上传和下载文件。对于[自定义 Agent](https://docs.harborframework.com/agents/custom-agents)，可以把智能体装进沙箱，也可以让它在外部通过接口操作沙箱。选择运行方式时，先看题目需要哪些能力。能运行服务端脚本的 Linux 容器，离具备 Windows 桌面、Unity 编辑器、显卡和登录态的客户端测试机还有一段距离。

还有一个容易忽略的区别。**题库存放在本地，模型请求仍可能发往远端。** 私有源码、日志和玩家数据能否进入模型上下文，需要在接入真实项目之前确认。

## 三、怎样把自己的需求做成一道题

回到领奖问题。为了看清框架的工作方式，我们把时间换成整数秒，写了一道可以独立运行的教学题。它使用虚构数据，没有依赖游戏工程。

> 修复 `/app/reward.py` 中的 `can_claim(now, start, end)`。活动从开始时刻起允许领奖，到达结束时刻立即停止。函数签名保持不变，返回布尔值，适用于任意满足 `start < end` 的整数秒区间。

把题面和运行材料放进一个目录，就是一个 [Harbor 任务](https://docs.harborframework.com/tasks/overview)。示例的全部文件如下。

```text
tasks/
└── reward-window/
    ├── instruction.md           Agent 收到的题面
    ├── task.toml                时间、资源、交付物和判分方式
    ├── environment/
    │   ├── Dockerfile           固定 Python 环境，复制初始程序
    │   └── reward.py            有缺陷的代码
    ├── solution/
    │   └── solve.sh             已知正确的参考修复，供 oracle 运行
    └── tests/
        └── test.sh              运行验收用例，保存检查明细和分数
```

[初始代码](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/harbor-agent-evaluation/tasks/reward-window/environment/reward.py)把结束时刻也算在了可领取范围内。参考修复把 `start <= now <= end` 改成了 `start <= now < end`。判分器不要求 Agent 写出同样的表达式。只要交付的函数满足题面规定的行为，其他写法同样可以通过。

[验收脚本](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/harbor-agent-evaluation/tasks/reward-window/tests/test.sh)检查了两个窗口。对于从 100 秒到 200 秒的活动，检查开始前、开始时、中间、结束前一秒、结束时和结束后。再换成仅持续一秒的活动，检查 7200 秒能领、7201 秒不能领。后一组能发现某些在普通活动里看不出的错误，例如直接把持续一秒的活动当成无效活动。

本题规定八项全过才得 1 分，否则得 0 分。脚本把每项输入、期望值和实际值写入 `checks.json`，把最终得分写到 `/logs/verifier/reward.txt`。前者是我们给这道题加的诊断记录，后者是 Harbor 约定的[判分接口](https://docs.harborframework.com/tasks/verifier)。如果团队需要分别记录正确性和性能，也可以按接口写入包含多个数值指标的 `reward.json`。

## 四、为什么参考答案也可能得零分

使用 Harbor 时，有一个配置值得在接入第一道题之前弄明白。**作答和判分要不要共用同一个环境？**

在**共享判分**模式下，Agent 交卷后，判分器在这个工作环境里检查结果。它能直接看到文件、仓库历史和其他运行状态。比如一道 Git 恢复题，验收需要确认提交历史是否正确，只交两个改过的文件远远不够。共享环境很方便，代价是作答期间对依赖、进程和工具的改动也可能影响验收。

在**独立判分**模式下，Harbor 为判分器另起一个干净环境。它不会自动继承作答时的整个文件系统。像领奖题这样只需交付一个文件的任务，正好可以把交付范围写得很明确。

下面摘自示例的 [task.toml](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/harbor-agent-evaluation/tasks/reward-window/task.toml)。`artifacts` 是顶层配置，写在各个分区之前。

```toml
schema_version = "1.1"
artifacts = ["/app/reward.py"]

[verifier]
environment_mode = "separate"
timeout_sec = 30.0
```

这几行告诉 Harbor，把作答环境里的 `/app/reward.py` 取出来，在独立判分环境的同一路径还原，再运行验收。为验证这一步，我们在 Harbor 0.28.0 上跑了三组对照。三组都没有调用模型，目的是把框架行为和模型能力分开观察。

| 运行方式 | 判分器拿到的程序 | 通过检查 | 题目得分 |
| --- | --- | ---: | ---: |
| [`oracle` 执行参考修复](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/harbor-agent-evaluation/evidence/reference/checks.json) | 修复后的文件 | 8/8 | 1 |
| [`nop` 保持初始状态](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/harbor-agent-evaluation/evidence/baseline/checks.json) | 有缺陷的原文件 | 6/8 | 0 |
| [`oracle` 执行相同修复，去掉交付物声明](https://github.com/dean-winston/dean-winston.github.io/blob/main/assets/harbor-agent-evaluation/evidence/no-transfer/checks.json) | 判分环境自带的原文件 | 6/8 | 0 |

第三次只从题目副本里删掉了 `artifacts` 那一行。参考脚本仍然执行成功，判分器也正常运行，Harbor 记录的异常数为零。可是新容器从原始镜像启动，里面本来就有一份旧的 `reward.py`。没有收到修复文件，它便完整地测了一遍旧程序。两处失败恰好都出现在活动结束时刻。

这也解释了为什么新题值得先跑两个对照。**`oracle` 检查已知正确的解法能否走完整个流程，`nop` 检查什么都不做能否蒙混过关。** 两者都符合预期之后，还可以故意只修一半，确认测试能识别典型错误。两组对照通过，仍不能保证验收覆盖了全部业务规则。

## 五、从本地运行到读懂报告

[下载配套示例和三组实测记录（ZIP）](/assets/harbor-agent-evaluation/harbor-guide.zip)，也可以在 GitHub 上[浏览完整题目](https://github.com/dean-winston/dean-winston.github.io/tree/main/assets/harbor-agent-evaluation/tasks/reward-window)。

复跑前，准备一个能访问 Docker 引擎和 Docker Compose 的 Linux 或 WSL2 终端。首次构建需要能获取示例指定的 Python 基础镜像。若已安装 [uv](https://docs.astral.sh/uv/)，可以用 `uv tool install 'harbor==0.28.0'` 安装本文使用的版本。

在包含 `tasks/` 的目录里执行下列命令。建议先把资料包解压到 WSL 的 Linux 文件系统中，使用全新的工作目录。

```bash
harbor --version
docker compose version
docker info >/dev/null
export HARBOR_TELEMETRY=off

harbor run -p ./tasks -a oracle -n 1 -k 1 -r 0 --job-name reference
harbor run -p ./tasks -a nop    -n 1 -k 1 -r 0 --job-name baseline
```

这两条评测命令不调用模型。第一条运行题目自带的参考脚本，第二条直接交卷。预期分别得到 `Mean = 1.000` 和 `Mean = 0.000`，两次 `Exceptions` 都为 0。要复现上一节的第三次实验，可以在同一目录执行以下命令，保留原题不变。

```bash
cp -R ./tasks ./no-transfer
sed -i '/^artifacts =/d' ./no-transfer/reward-window/task.toml
harbor run -p ./no-transfer -a oracle -n 1 -k 1 -r 0 --job-name no-transfer
```

换成真实 Agent 后，可以先让 Harbor 预览计划。下面沿用本机第一阶段的模型标识，其他环境应换成自己服务支持的模型。

```bash
harbor run -p ./tasks -a codex -m openai/gpt-6.2-astra -n 1 -k 3 -r 0 --dry-run
```

这里 `-p` 指向题库，`-a` 选 Agent，`-m` 选模型。三个数字分别控制最大并发数、每题独立作答次数和发生可重试异常时的重试上限。**重复作答用于观察稳定性，异常重试用于处理运行故障。** 这次预览生成了 3 次计划，尚未验证模型凭据或服务可用性。配置好模型服务并移除 `--dry-run` 后才是真实作答，会使用模型额度。

### 遇到零分，先查哪份记录

执行 `harbor view jobs` 可以打开[本地结果查看器](https://docs.harborframework.com/results/view-job-results)。如果直接读文件，我习惯按下面的顺序排查。

| 想回答的问题 | 在哪里找 |
| --- | --- |
| 这批任务有多少次正常完成，有多少次异常？ | `jobs/<批次>/result.json` |
| 某次尝试在哪个阶段停下，是否拿到了有效分数？ | `jobs/<批次>/<尝试>/result.json` 和该次运行日志 |
| 判分器具体测出了什么？ | 尝试目录下的 `verifier/`，例如本题的 `checks.json` 和 `reward.txt` |
| 实际交付了哪个文件？ | 尝试目录下的 `artifacts/`，本题可直接查看 `app/reward.py` |
| Agent 为什么会这样做？ | 支持轨迹记录的 Agent 可查看 `agent/trajectory.json` 中的命令、工具返回和对话 |

在此前的三道 Terminal-Bench 2.1 公开题验证中，我们遇到过两次安装依赖失败。当时模型还没有开始作答。另一次 Git 题运行约 388 秒，其中准备 Agent 用了约 325 秒，真正作答只用了约 41 秒。想判断开发者要等多久，应看端到端耗时。想判断 Agent 解题是否变快，则要把环境准备、作答和验收分开看。

## 六、如何把团队现有的回归测试变成题库

不少团队已经有持续集成（CI）、自动化回归和测试服。要接入 Harbor，最值得复用的就是这些验收能力。

现有 CI 通常从一份已经提交的改动开始，回答“这份修改能否通过回归”。用 Harbor 评测 Agent 时，起点往前移一步。给它缺陷描述和修复前的版本，让它自己产出改动，然后把改动交给原有的回归流程。这样，同一套测试还能回答另一个问题。**只给当时已知的信息，Agent 能否独立做出合格的修复？**

每新增一道题，就把它放到 `tasks/` 下，与 `reward-window/` 并列。原来的 `-p ./tasks` 命令会读取整个题库。开发新题时，用 `-p ./tasks/reward-window` 这样的路径单独调试一道题即可。题目多了以后，还可以用 `dataset.toml` 引用已有目录，把同一道题编入不同的专题集。

游戏项目可以按环境复杂度逐步接入。

| 候选题 | 需要固定的初始状态 | 最有价值的验收 |
| --- | --- | --- |
| 活动时间、奖励计算、配置校验 | 一份脚本、配置快照和可控的时间输入 | 边界值、异常输入、原有正确行为 |
| 重复领取、断线重连、跨服切换 | 独立服务实例、可重置的角色和数据库快照 | 返回值、持久化状态、重复请求和清理结果 |
| Unity 界面与客户端交互 | 可还原的工程、指定版本编辑器、图形会话与测试账号 | 实际操作结果、界面状态、日志及截图 |

第一类通常最容易落地。第二类可以用多容器环境组织依赖，也可以让验收脚本调用已有的隔离测试服务。第三类需要先解决图形会话、工程还原、实例调度和结果回传。本文实测覆盖了 Linux 容器里的公开题和教学题，尚未验证真实游戏服务或 Windows Unity 工作流。

选题时，可以先问负责修复的同事三个问题。**旧版本能否稳定复现？历史修复能否稳定通过？换一种正确写法，验收会不会误判？** 三个问题都有答案，才值得把这道题放进长期维护的题库。打包时还要排除后续提交、修复补丁和包含答案的说明，避免智能体从仓库历史中直接找到解法。

最后回到开头那份项目指南。固定十道题的版本，每题用两套配置各跑三次。除指南外，保持其他条件一致，交错安排两组执行顺序。报告中逐题列出三次通过了几次、作答耗时、模型用量和环境异常，并保留失败产物供复核。

如果只看总分，很容易混淆两种改进。一种是 Agent 终于找到了正确的构建命令，另一种是它在本来就能编译的情况下，也能修好更多业务缺陷。

如果收益主要来自前者，就把构建步骤写得更明确。如果某类问题依然反复失败，就回到那几道题，检查缺少的是业务背景、操作工具，还是验收规则。下次换模型、升级 Agent 或调整指南，仍可用同一批题验证判断。

这就是 Harbor 对研发团队最实际的价值。**把一次修复中已经付出过的复现和验收成本，变成以后每次调整 AI 开发工具时都能再用的证据。**

---

### 延伸阅读

- 从[核心概念](https://docs.harborframework.com/core-concepts)和[运行作业](https://docs.harborframework.com/jobs/run-a-job)了解一次评测如何组织。
- 按[本地题库](https://docs.harborframework.com/datasets/create-a-dataset)、[独立判分](https://docs.harborframework.com/tasks/separate-verifier)与[交付物传递](https://docs.harborframework.com/tasks/artifacts)的说明，把示例替换为自己的题目。
