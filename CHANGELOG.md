# Changelog

## 1.13.0

> 2026-12-15 发布。**改名为 `collab-pair`，定位升级为跨端 Agent Skill + DSH 插件**：同一份标准 Agent Skill（`skills/collab-pair/SKILL.md`）可装到 Claude Code 与 Codex，也可由 DSH 插件自动注册；DSH 的 `collab_*` 工具与 `/collab` 命令继续提供经理↔员工协作、配对码跨设备、共享单对话、阶段与待办。旧包停止更新并标记弃用，请迁移到 `collab-pair`。回滚点：v1.12.0（npm）。

### 改名与定位

- npm 包名、DSH 插件名与仓库名统一为 `collab-pair`：`npm i -g collab-pair` / `dsh plugin add collab-pair`；仓库为 https://github.com/awa1231/collab-pair ，npm 页面为 https://www.npmjs.com/package/collab-pair 。
- 改名：旧包 `dsh-collab-pair` → `collab-pair`。旧包已弃用，不再接收 1.13.0 及后续更新；旧版本仍可安装，但建议迁移到 `collab-pair`。
- Claude Code 安装：`node skills/install-skill.mjs --target claude`，或复制 `skills/collab-pair/` 到 `~/.claude/skills/collab-pair/`（项目内 `.claude/skills/collab-pair/`）；Codex 安装：`--target codex`，或复制到 `~/.codex/skills/collab-pair/`（项目内 `.codex/skills/collab-pair/`）。DSH 插件会自动注册内置技能，无需手动安装技能。
- README 全篇重写为“Agent Skill（Claude Code / Codex / DSH）”优先：顶部给出三种安装方式；把任意 Agent 用 `curl` 读写共享对话（`/s/:id/events`、`/s/:id/send`）提到靠前；配对码、共享对话、阶段队列、待办队列、配置、限制、ntfy 稳定性等功能章节保留；DSH 专属章节统一标注 `[DSH plugin]` / `[DSH 插件]`。
- `skills/collab-pair/SKILL.md` 的 `description` 更新为跨端触发语（含 Claude Code / Codex / DSH 与中文触发词），正文统一使用 `collab-pair`；frontmatter 仍只有 `name` / `description` / `license`，行数保持在 120–180。
- `skills/install-skill.mjs` 的用途说明统一使用 `collab-pair` 名称，安装路径与 `--target` / `--project` / `--dest` / `--force` 行为不变。

## 1.12.0

> 2026-12-15 发布。新增**内置 Agent Skill**：标准 Agent Skills 布局（`skills/collab-pair/SKILL.md`，frontmatter 仅 `name`/`description`/`license`），装插件后 DSH 自动注册为 `collab-pair` 技能；同一份文件可复制到 `~/.claude/skills/collab-pair/`（Claude Code）或 `~/.codex/skills/collab-pair/`（Codex），附 `skills/install-skill.mjs` 一键安装（`--target claude,codex`、`--project`、`--dest`、`--force`）。SKILL.md 含 DSH 工具/命令操作手册，以及任意 Agent 用 curl 读写共享对话（`/s/:id/events`、`/s/:id/send`）的协议说明。回滚点：v1.11.0（npm）。

### Agent 技能

- 新增 `skills/collab-pair/SKILL.md`：按 Agent Skills 标准只保留 `name`、`description`（≤1024 字符）、`license` 三个 frontmatter 字段，`description` 合并中英文触发词；正文改为跨 agent 中性口吻，覆盖经理/员工多对话协作、跨设备配对（局域网 / ntfy）、共享单个对话、阶段队列与验收、对话待办，并附工具/命令速查、返回字段与常见坑。
- 新增「在任意 Agent 中使用共享链接（Claude Code / Codex / curl）」章节：说明 `GET /s/:id/events`（`since` / `wait`、`next`）与 `POST /s/:id/send`（仅 write 档、token 鉴权）；DSH 专属的 `collab_*` 工具与 `/collab` 命令单独成节并标注「在 DSH 中」。
- 新增 `skills/install-skill.mjs` 零依赖安装脚本：`--target claude,codex` 安装到 `~/.claude/skills/collab-pair` 与 `~/.codex/skills/collab-pair`，`--project` 安装到当前项目的 `.claude/skills` 与 `.codex/skills`，`--dest <dir>` 指定技能根目录，`--force` 覆盖，已存在默认跳过；未知 target 退出 1。
- 宿主提供技能服务时，插件把该文件作为运行时技能注册为 `collab-pair`（`description` / 正文与 `resourceBase`）；宿主没有技能服务时跳过注册，其余功能不受影响。
- 技能只是只读指引，不改变插件行为；项目目标、任务拆解与验收标准仍由项目经理对话掌握。

### 测试与打包

- 新增 `test/skill-install.test.mjs`：覆盖 `--dest` 安装与内容一致、重复安装跳过、`--force` 覆盖、`--project` 路径、用户目录路径与未知 target 退出 1。
- `test/plugin.test.mjs` 结构断言改为标准 frontmatter（仅 `name` / `description` / `license`、name 小写连字符、description ≤1024、无顶层 `whenToUse`），并校验跨 Agent 章节与 120–180 行。
- `test/helpers/fake-ctx.mjs` 增加 `skills.register` 支持，并让 `effect` 按 Cordis 语义在注册时立即执行回调。
- `package.json` 的 `files` 继续包含 `skills`；`publish/sync.mjs` 复制 `skills/collab-pair/SKILL.md` 与 `skills/install-skill.mjs`；`check-pack` 断言更新为 14 条目（13 内容文件 + package.json），并显式要求技能文件与安装脚本存在；`preflight` 的 check-pack 标签同步更新。
- `test/sync.test.mjs` 覆盖技能文件与安装脚本原样复制；`test/share.test.mjs` 的打包计数更新为 14 条目 / 13 内容文件。

### 文档

- README 中英文新增「在其他 Agent 中安装（Claude Code / Codex）」小节（两条路径、安装命令、手动复制、DSH 无需手动安装）；「Agent skill / 智能体技能」更新为标准 Agent Skills 布局说明；发布包条目数更新为 13 内容文件 + package.json = 14 条目。

## 1.11.0

> 2026-12-03 发布。**已配对设备互通共享**：配对建立/分享 start-stop/60 秒心跳时通过中继广播 `share:announce`（仅未过期分享，含 url/token）；设置页「共享对话」分「我共享出去的 / 对方共享给我的」两段，对方条目可就地打开（插件内嵌视图，非浏览器页），write 档可直接回话；新增 `/collab share remoteList|remoteRead|remoteSend` 宿主代理（8 秒超时、`wait=5000` 短等待、只读/不可达/过期映射）。限制：内容流走 HTTP，跨网络不可达时只能看到列表不能打开；只接受已配对设备的 announce。回滚点：v1.10.0（npm）。

### 互通分享

- 中继新增 `share:announce`：payload 为 `{device, shares:[{id,title,mode,url,token,expiresAt,updatedAt}]}`；配对建立、分享 start/stop、每 60 秒心跳触发；入站按 device 整体替换并持久化。
- `/collab share` 新增 `remoteList` / `remoteRead` / `remoteSend`：列出配对设备分享、按 since 增量读取、向可写分享发送；只读返回 `read-only`，未知/不可达快速失败。
- 设置页分享面板拆为本机/已配对设备两段，并支持插件内嵌视图打开与回话。
- 限制：中继只传列表与 token；内容流直连对方 HTTP，跨网络不可达时只能看到列表、不能打开；只接受已配对设备的 announce。

## 1.10.0

> 2026-12-03 发布。新增**共享单个对话**：在设置页为任一对话生成链接，另一台设备用浏览器打开即可实时查看并可回话（view 只读 / write 可发送）。宿主内置 HTTP 服务（动态端口、LAN 出口地址自动探测）、`viewer.html` 单文件页面、事件环形缓冲（每分享 500 条，支持 since 增量与 20 秒长轮询）、令牌鉴权与 404 统一、30 次/分钟发送限流、TTL 到期自动清理、重启后分享仍有效。回滚点：v1.9.0（npm）。

### 共享对话

- `/collab share` 新增 `start` / `stop` / `list` / `status`；返回分享对象 `{id, token, url, mode, sessionId, title, expiresAt, port}`。
- 新增单文件 `viewer.html`：`GET /s/:id?t=` 页面、`GET /s/:id/events?t=&since=` 增量（无新消息长轮询 ≤20 秒）、`POST /s/:id/send`（只读档 403；可写档注入并受 30 次/分钟限流）。
- 事件 `{seq, at, role, text}`，每个分享保留最近 500 条；TTL 到期/停止/错 token/未知 id 均 404。
- 新配置键：`sharePort`（默认 0 动态端口）、`shareTtlMinutes`（5–10080，默认 1440）、`shareMaxEvents`（50–5000，默认 500）。
- 发布包新增 `viewer.html`，内容文件 11 + package.json = 12 条目；`check-pack` 与 sync 复制列表同步。

## 1.9.0

> 2026-11-27 发布。针对 30 分钟 ntfy 稳定性 soak 暴露的限流问题：空闲轮询 2.5s → 10s（可配）、429 按 Retry-After 或指数退避（10/20/40/60s，封顶 120s）、限流窗口内跳过轮询与 presence、`relayStatus` 暴露 `rateLimitHits` / `rateLimitedUntil` / `pollIntervalMs`，界面显示「限流等待中」。回滚点：v1.8.2（npm）与 `dist/releases/dsh-collab-pair-1.8.2.tgz`。

### ntfy 退避

- 空闲轮询可配置：`ntfyIdlePollMs` 默认 **10000**，夹在 2000–60000 ms；无消息时按该间隔轮询，有消息立即续拉。
- 429 处理：优先使用 `Retry-After`，否则按 10 / 20 / 40 / 60 秒指数退避（封顶 120 秒）；限流窗口内跳过轮询和 presence。
- `relayStatus` 新增 `rateLimitHits`、`rateLimitedUntil`（ISO 或 null）、`pollIntervalMs`，供界面显示限流状态与实际轮询间隔。
- 风险提示：公共 ntfy 同 IP 双端会使请求压力翻倍；默认间隔从 2.5 秒提高到 10 秒以降低 429。

## 1.8.2

> 2026-11-27 发布。功能与 1.8.0/1.8.1 相同（前两个版本因 npm 暂存发布未上线，改以 1.8.2 发布）。内容：配对码跨设备（局域网自动发现 + ntfy 兜底）、配对后员工自动可见、阶段通过/打回与失败重试、设置页默认 3 控件简洁视图。回滚点：v1.7.0 tag 与 `dist/releases/dsh-collab-pair-1.7.0.tgz`。

### 配对与连接

- 配对码：12 位 Crockford base32（无 I/L/O/U）+ 末位校验，显示为 `XXXX-XXXX-XXXX`；解析容忍空格/连字符/大小写与 `0`/`O`、`1`/`I`/`L`、`U`/`V` 混淆。
- 局域网自动发现：UDP 广播端口 **41234**，报文含 `magic` / `v` / `id` / `type` / `httpPort` / `ip` / `instance` / `deviceName`；生码方只回应 `id` 精确匹配的 query，同 IP 10 秒内最多 5 次。
- 内嵌 hub：局域网模式由插件启动 `hub.js --port 0`（动态端口），不经第三方；跨网络回退 ntfy.sh（非端到端加密、有免费配额）。
- 配对后远端员工自动可见：生码方的员工出现在入码方的远端员工列表；`pair status` 返回 `workers`（并在 `peer.workers` 镜像）为 `[{alias,label,device,online}]`，空态为 `[]`，可直接关联/解除、派发与回报。
- 传输选择：`pair join` 支持 `transport: "auto" | "lan" | "ntfy"`；`auto` 先局域网再回退 ntfy，`lan` 不静默回退，`ntfy` 跳过 UDP；失败原因新增 `no-transport`。
- 员工会话状态条（进行中）：员工会话顶部显示经理标题、当前轮次、上次回报时间。

### 阶段

- 阶段验收结论与失败重试（进行中）：stage 视图新增 `verdict: "passed" | "rejected" | null`、`verdictNote`、`completedAt`，status 允许 `failed`；`/collab stage complete` 可带 `verdict` + `note`，打回/失败阶段可用 `retry` 重试并重新派发，非 failed 阶段调 retry 会报错。

### 工程

- 新增 `test/pair.test.mjs`（编解码/派生稳定性/命令契约/workers/transport 契约）与 `test/pair-integration.test.mjs`（真 hub + 两个 fake ctx 的 join/dispatch/report，CI 无 UDP 时优雅 skip）；新增 stage 契约/失败重试测试。
- 新增默认跳过的 ntfy 链路测试（`RUN_NTFY=1` 手动跑）：双端 presence 与 >2400 字符分片重组。
- README 新增中英「配对码 / Pairing code」章节；手动 hub 配置标注为高级路径。

## 1.7.0

> 2026-11-27 发布。重点：送达不再静默丢（hub epoch 重对齐 + 本地/远端/汇总三级持久 outbox）、界面状态可信（时间戳/过期提示/门控/可观测中继）、工程底座补齐（32 用例、CI、版本单一来源、一键 preflight）。回滚点：v1.6.0 tag 与 `dist/releases/dsh-collab-pair-1.6.0.tgz`。

### 送达可靠性

- hub 启动生成 `instance` 与 `protocol: 2`，`/v1/head` 与 `/v1/poll` 都返回实例；客户端持久化 `{instance, cursor}`，实例变化时丢弃旧游标并重新对齐，修复 hub 重启后的静默断流（P0-1）。
- 中继轮询改为**处理成功后再推进 cursor**；检测到 `id > cursor + 1` 时记录 gap 并重新检查 `/v1/head`，不再先推进后处理导致单条消息永久跳过（P1-10）。
- 本地回报改用持久 outbox：`requestId` 幂等、指数退避（1s/5s/30s/2m/10m）、上限 5 次后标记失败、插件启动扫描重发；投递成功后才清 pending，失败可在状态中看到（P0-3）。
- 远端链路同样落盘：`remote_outbox` 持久化 dispatch / report / done / error 的重试（远端 report 并入 link outbox），删除旧的单次 60 秒内存重试；`remote_inbound` 落盘并在启动时恢复，digest 改为按 manager 的持久队列（`digest:<managerId>`）且 `forget` 前先强制 flush link outbox；outbox 超过重试上限置为 failed 并保留最后一次错误（A2）。
- hub 请求体超限返回 **413**（Content-Length 预检/读取累计超限；其它错误保持 400）。
- hub 安全默认收紧：token 必须显式提供且至少 8 字符、日志只打印 SHA-256 指纹、默认绑定 `127.0.0.1`（LAN 需显式 `--host 0.0.0.0`）、端口/host/token 参数校验。
- `relayStatus` 增加最近成功轮询、连续失败次数、连接窗口判断，并暴露 `protocol` / `instance`；设置页显示「已连接 / 断开·重连中」而不是只升不降。
- `collab_status` 与看板返回 `delivery` 视图（投递中/失败、尝试次数、错误详情），把「等待回报」和「投递未确认」分开显示。

### 界面

- 看板显示「读取于 HH:mm:ss」，超过 60 秒标记「可能过期」；窗口重新可见时轻量重读，不再出现半实时半过期的状态（B1）。
- 阶段队列「开始 / 完成」接入真实门控：上一轮未回报、已有 active 阶段、前一个阶段未完成时禁用并给出原因（B2）。
- i18n 收口：清理「标签：值」硬编码冒号拼接、英文界面残留中文、未引用的 i18n 键（B3）。
- 跨设备卡片补充中继可观测性与风险提示：hub 内存 15 分钟上限、ntfy 非端到端加密、长报告可能丢、`127.0.0.1` 只对本机有效（B4）。
- `collab_stage action=list` 的 stage 视图补 `summary`（未完成阶段为 `""`，不再让界面渲染缺失字段）；看板的 stage 记录也保持 summary 为字符串。

### 中继资源与状态机

- hub 资源上限与限流：每房间 4 MB（超限丢最旧并只 warn 一次）、空房间与 waiter 清理、按来源 IP 的令牌桶约 120 请求/分钟（超限 **429**；`/v1/health` 不计入且不再暴露房间数）；413 改为 Content-Length 预检。
- 状态机门控收敛：`collab_done` 只在存在 active link 时出现（不再出现「一点就报错」的入口）；`collab_link` 在 `role=worker` 且带 task 时显式报错，不再静默丢弃输入；永久员工结束后不再阻止新建员工（可升格）。
- 死符号清理：删除 `remoteState`、`remoteDomain`、`isManager`/`isWorker`；`STOPPED` 保留用于历史记录兼容并在注释中说明用途。
- 配置键统一：`relayMode` 为规范键，`/collab relay` 同时接受 `mode` 兼容别名，读回同时给出两个字段。
- 持久记录加上限与 TTL：link outbox 20、remote outbox 20、remote inbound 20、manager digest 50，统一 7 天过期，启动扫描时顺带清理。

### 工程

- 测试底座：`test/hub.test.mjs`（鉴权/房间/顺序/413/TTL/重启实例）、`test/sync.test.mjs`（幂等/缺文件/id 重写/--check 脏净；干净单树 checkout 自动 skip）、`test/plugin.test.mjs`（假 ctx 装配与 storage 回退）、`test/version.test.mjs`（不一致数据非零退出、单树自动布局）、`test/client-contract.test.mjs`（4 条界面契约：看板/relay/delivery/stage view）；`test/index.mjs` 已全部引入，全量 32 用例。
- CI 单树化：`.github/workflows/ci.yml` 只跑语法、`node --test test/`、`check-version`、`check-pack`；**移除跨树 sync 依赖**（干净 runner 没有 publish 兄弟目录），Node 20/24 与 `engines.node >=20` 一致。
- 一键 preflight：`scripts/preflight.mjs` / `npm run preflight` 顺序执行语法 → 测试 → check-version → check-pack → 本机 sync --check；没有 publish 树时明确提示「本机专用，已跳过」而不是崩溃。
- 可追溯：`package.json.version` 为唯一真源，`sync.mjs` 生成发布包元数据并支持 `--check`；`scripts/check-version.mjs` 校验 A/B/C + ENGINE + CHANGELOG + 同名 tgz（干净单树 checkout 自动按 A=B=C 检查）；`scripts/check-pack.mjs` 断言 10 个内容文件 + package.json、含 hub.js/LICENSE/CHANGELOG、无 `*.tgz`。
- 发布流程：`PUBLISH.md` 重写为「流程 + 校验清单 + 回滚」，不再写死版本/登录状态；明确 `..\..\publish\sync.mjs` 的 C 仓库路径、`git push`/`npm publish` 两个人工授权卡口、tag + 上一个 tgz 的回滚方式；历史 20 个 `.tgz` 归档到 `publish/dist/releases/`。
- 文档与元数据：A 树补 `LICENSE` / `CHANGELOG.md`，README 取发布版并统一设置页名称为「协作待办 / Collab To-do」；A 的 `package.json` 增加 `test` / `check` / `pack:check` / `preflight`，发布物仍不带 `prepack`。
- 界面契约测试：已交付 `test/client-contract.test.mjs`（4 用例，由 `test/index.mjs` 引入）：看板字段、relay 状态、delivery 视图、stage view summary，以及「字段被改名时检查器必须报错」的反向断言。

## 1.6.0

- Report batching for managers with several workers: reports are collected for 30s (or 6 reports) and delivered as one digest, blocked first; the next digest waits until the manager finishes the previous one. A single-worker manager still gets immediate reports.

## 1.5.4

- Settings page simplified: compact header, a three-step quick guide with expandable detailed instructions, and collapsible cross-device / all-tasks cards.
- GitHub star button moved into the header row.

## 1.5.3

- Queue reliability: strict `remove` index, 100-item cap with done trimming, `reset` action/button for stuck `sent` items, startup recovery only for queues the user started, `resume` sends the next item, `failed` state (with auto-pause) on error/aborted turns, client session-race and read-error handling, and rpcId-only turn claims.

## 1.5.2

- Cross-device readiness: `hub.js` prints LAN addresses; Settings and **Test connection** warn when the hub URL is `127.0.0.1`/`localhost`; README checklist (reachable health URL, same room/token, distinct device names, files are not shared).
- The manager prompt now tells it to use `collab_remote` for workers on another device instead of creating a duplicate local worker.

## 1.5.1

- English title prefixes: `[Manager]` / `[Worker]` follow `language: en`; Chinese defaults stay for zh.
- Custom `prefixManager` / `prefixWorker` still override; switching language re-prefixes linked titles on reload.

## 1.5.0

- Conversation to-do queue for **any** conversation: pre-write a series of prompts; the next is sent when a turn ends; pause, resume and clear are supported.
- Renamed the displayed plugin to **协作待办 / Collab To-do** and rewrote the intro/descriptions to lead with collaboration, with the to-do queue as the supporting feature.
- Managers keep the stage queue for dispatching worker stages.

## 1.4.3

- Manager mode: right-click **Set as project manager (start)** creates a starter worker and sends the conversation a bootstrap instruction.
- The manager prompt now tells it to create workers itself, delegate execution, keep its context for review and dispatching, and confirm the goal before the first stage.

## 1.4.2

- The to-do list (stage queue) card is always visible; when the conversation is not a manager it explains how to make it one.
- Renamed the card to “阶段待办（To-do）” / “To-do list”.

## 1.4.1

- Moved the GitHub star button to the top of the Settings page.

## 1.4.0

- Settings page: **Cross-device** card (off / self-hosted hub / free ntfy.sh) with save, connection test, status, worker aliases and remote worker links.
- Settings page: **Stage queue** card — pre-write stages, start one, complete it to auto-dispatch the next, remove pending ones.
- Right-click a conversation → **Set as project manager (new worker)**, which creates and links a worker.
- Host: free ntfy.sh transport (chunked, room+token topic), `collab_stage`, explicit `relayMode: off` is honored, and `keepToken` on relay saves.

## 1.3.1

- Added a **Star on GitHub** button at the bottom of the Settings page.
- Added repository/homepage metadata so npm links back to the GitHub repo.

## 1.3.0

- Cross-device collaboration: `hub.js` relay plus `collab_remote` (`alias` on the worker device, `link` on the manager device).
- Remote reports capture the worker's final reply at turn end and are delivered to the manager like local reports.
- Fixed assistant text extraction (`data.message.content`) so relayed final output is not empty.

## 1.2.4

- Fixed the published client bundle registering `@local/collab-pair` instead of `dsh-collab-pair`; the Settings section mounts again.
- Added a publish-time sync script that derives the client id from the package name.

## 1.2.3

- Added `collab_worker_create`: create a named worker conversation with a preset/model, link it, and optionally dispatch the first round.

## 1.2.2

- `maxRounds: 0` (new default) means unlimited rounds per worker.
- Status/board report `maxRounds: null` when unlimited.

## 1.2.1

- Backfill the project name for links created before projects existed.

## 1.2.0

- Temporary links (auto-unbind on `collab_done`) and permanent links (stay until `collab_unlink`).
- Projects: a manager's workers share a project name, editable with `collab_project`; the board groups by project.

## 1.1.0

- Message language (`zh` / `en`) with a Settings selector and `/collab language`.
- Unattended runs: watchdog reminders, one relay retry, recovery after plugin reloads, cold-session resume.
- Visual task board with working state, wait time, and reminder counts.

## 1.0.1

- Fixes to the published bundle and install flow.

## 1.0.0

- Initial release: manager/worker links, multi-worker dispatch, report relay, title prefixes, settings page.
