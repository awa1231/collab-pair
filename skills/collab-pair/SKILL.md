---
name: collab-pair
description: Use when the user asks for multi-agent collaboration, a project-manager conversation dispatching work to workers, cross-device pairing, sharing a conversation link, stage acceptance, or a conversation to-do queue. 中文触发词：派活、多员工、项目经理、建员工、跨设备配对、连接另一台设备、配对码、共享对话、分享链接、view/write 回话、阶段、验收、打回、重试、对话待办、提示词队列。Works in Claude Code / Codex / DSH: shared links are read and written from any agent with curl; DSH adds the collab_* tools and /collab commands.
license: MIT
---

# collab-pair 使用指南

本技能适用于任意 Agent（Claude Code、Codex、DSH 等）。非 DSH 的 Agent 没有 `collab_*` 工具，**能直接使用的只有共享对话的 HTTP 接口**；DSH 专属工具与 `/collab` 命令集中在「在 DSH 中」一节，不要在没有这些工具的宿主里假装调用。

## 1. 这是什么

- **经理 ↔ 员工多对话协作**：一个项目经理会话把任务按轮派给多个员工会话，员工汇报后由经理验收、续派或收尾。
- **跨设备配对**：两台设备用配对码建立连接，优先局域网自动发现，失败可回退到 ntfy.sh 公共中继。
- **共享单个对话**：把一个对话变成网页/HTTP 事件流，另一台设备或任意 Agent 可以查看，`write` 模式下还能回话。
- **阶段队列**：经理预先写好多个大阶段，当前阶段通过验收后自动进入下一阶段，被驳回的阶段可重试。
- **对话待办**：任意对话预置一串提示词，当前回合结束后自动发下一条。
- 一个项目经理可管理多个员工，每个员工有独立轮次；一个对话同一时间只能属于一个经理或一个员工的经理。
- 插件只连接对话：目标、拆解、验收标准由项目经理掌握，不代填也不重复收集。

## 2. 在任意 Agent 中使用共享链接（Claude Code / Codex / curl）

共享链接由 DSH 侧生成（`/collab share` 或设置页）。形如 `http://<host>:<port>/s/<id>?t=<token>` 的 URL 同时包含 `id` 与 `token`；其他 Agent 不需要安装插件，只要能执行 `curl` 即可读取或（write 档）回话。

### 读取

```bash
curl "http://<host>:<port>/s/<id>/events?t=<token>&since=0&wait=0"
```

- 返回 JSON 包含 `ok`、`events:[{seq,at,role,text}]`、`next` 以及 `share:{mode,title,status}`；`mode` 在 `share.mode`（若顶层也有 `mode`，值相同）。
- `since` 用上一次返回的 `next`（首次传 0）；`wait` 范围 0–20000 ms，0 表示立即返回，越大越接近长轮询；持续读取可用 `since=<next>&wait=20000`。
- `events` 只包含 `seq > since` 的事件，按 `seq` 递增；`role` 通常是 `user` 或 `assistant`；`next` 是当前可用的最新序号。
- 404 表示分享不存在、已停止、已过期或 token 错误；不要把它当成“暂无新消息”继续空转。

### 写入（仅 write 档）

```bash
curl -X POST "http://<host>:<port>/s/<id>/send" \
  -H "content-type: application/json" \
  -d '{"t":"<token>","text":"..."}'
```

- 成功返回 `{"ok":true,"queued":true}`；view 档返回 403 `read-only`；空文本返回 400；频率过高返回 429；分享失效返回 404。
- 写入的文字会作为**用户消息**注入被共享的对话，请只发送用户授权的内容，不要注入破坏性指令。

### 网络与安全

- `http://<host>:<port>` 必须是**你能访问到的地址**：同机用 `127.0.0.1`，跨机器用对方的局域网 IP，不能照抄对方本机的 `127.0.0.1`。
- 服务是明文 HTTP，默认仅局域网可达；跨网络需 HTTPS 隧道或端口转发，并放行防火墙。
- **token 即凭据**：链接、查询参数和请求体里都带有它；不要写进公开日志、汇报、截图或版本库。不要把 view 链接误当 write 链接使用。

## 3. 在 DSH 中：工具、命令与协作流程

以下内容只在安装了 `collab-pair` 并暴露这些工具的 DSH 会话中可用；其他 Agent 只作背景了解。

### 快速判断

| 用户想要 | 在 DSH 中该做什么 |
| --- | --- |
| 「派活 / 多员工 / 你来当项目经理」 | `collab_worker_create` → `collab_dispatch` → 等回报/验收；先确认项目目标。 |
| 「连另一台设备 / 配对」 | 一端 `/collab pair code`，另一端 `/collab pair join {"code":"..."}`；看清用户在哪台设备。 |
| 「共享这个对话」 | `/collab share {"action":"start","mode":"view"或"write","ttlMinutes":1440}`，把 `share.url` 交给对方。 |
| 「阶段 / 验收 / 打回 / 重试」 | `collab_stage`，`complete` 带 `verdict` + `note`；失败阶段用 `retry`。 |
| 「对话待办 / 发完这条再发下一条」 | `/collab queue {"action":"add","prompt":"..."}`，再 `start`/`pause`/`resume`。 |
| 不确定当前角色/进度 | 先 `collab_status`（员工看经理与当前任务，经理看全部员工与 `delivery`）。 |

### 流程 A：经理建员工并派工 → 回报/验收 → 阶段推进

1. 先确认项目目标；用户没给目标时先问清楚，不要自行编造。
2. 需要人干活时调用 `collab_worker_create`（可选 `name`、`preset`、`provider`+`model`、`mode`、`project`、`task`、`acceptance`）；它会新建并自动关联员工。
3. 用 `collab_dispatch({ worker, task, acceptance })` 派发下一轮；只有一个员工时可省略 `worker`。任务写清目标、范围、交付物。
4. 员工执行任务后调用 `collab_report({ summary, status, details, next })` 并结束本轮回复；`status` 取 `done`/`partial`/`blocked`。经理不要替员工干活，员工不要调用经理工具。
5. 经理自动收到回报，验收后再派下一轮或 `collab_done` 收尾（可选 `all:true`）；`temporary` 链接收尾即解绑，`permanent` 保留关联。
6. 阶段队列：经理用 `collab_stage({ action:"add", worker, title, prompt, acceptance })` 预写阶段；`start` 开始并派发第一阶段；员工回报后用 `collab_stage({ action:"complete", worker, verdict:"passed"|"rejected", note, summary })` 验收，通过则自动派发下一阶段。
7. 被驳回的阶段变成 `failed`；等该员工没有待回报轮次且没有进行中阶段时，用 `collab_stage({ action:"retry" })` 重新派发；非 failed 阶段不能 retry。
8. 阶段操作前可先 `collab_stage({ action:"list" })` 或 `collab_status` 确认没有未回报轮次；`remove` 只删除 pending 阶段，`clear` 清空待开始阶段。

### 流程 B：跨设备配对

1. 设备 A 在对话里执行 `/collab pair code`，得到形如 `XXXX-XXXX-XXXX` 的 12 位配对码（末位是校验位）。
2. 设备 B 执行 `/collab pair join {"code":"...","transport":"auto"}`。`transport` 为 `auto`（默认，先局域网再回退 ntfy）、`lan`（只局域网，失败不静默回退）、`ntfy`（跳过局域网发现）；输入容忍空格/连字符、大小写和常见形近字符混淆。
3. 配对成功后，A 的员工出现在 B 的远端员工列表；用 `collab_remote({ action:"link", device, worker, name })` 关联。之后派发、回报、阶段队列与本机员工一致。
4. 用 `/collab pair status` 查看 `transport`、`peer`、`workers`；`rotate` 生成新码并使旧码失效；`unpair` 断开。
5. 局域网通过内嵌 hub 的 UDP 广播发现（端口 41234），需同一二层网络，首次使用放行防火墙；跨网络回退 ntfy.sh，消息不加密且免费档有配额/限流。`join` 失败原因有 `bad-code`、`not-found`、`timeout`、`http-error`、`no-transport`，按原因换传输或检查网络。

### 流程 C：共享单个对话（DSH 端操作）

1. 在要共享的对话里执行 `/collab share {"action":"start","mode":"view"|"write","ttlMinutes":1440}`。`view` 只读，`write` 允许回话；`ttlMinutes` 到期自动失效。返回包含 `id`、`token`、`url`、`mode`、`expiresAt`。
2. 把 `share.url` 交给对方，用浏览器打开或按第 2 节用 curl/其他 Agent 读取。链接含 token，本身就是凭据。
3. 停止、查看：`/collab share {"action":"list"}`、`{"action":"status"}`、`{"action":"stop","id":"..."}`；已停止、过期、未知 id 或错误 token 都返回 404。
4. 配对设备之间可用 `/collab share {"action":"remoteList"}`、`remoteRead`、`remoteSend` 共享列表并回话；内容流直接走 HTTP，跨网络未打通时只能看到列表、打不开内容。
5. 共享链接的通用读取/写入方式见第 2 节；不要把 `viewer.html` 或分享 token 写进报告、日志或公开聊天。

### 12 个工具

| 工具 | 角色 | 用途 |
| --- | --- | --- |
| `collab_sessions` | 任意 | 列出最近对话（id/标题/是否已加入协作），挑协作对象。 |
| `collab_link` | 任意 | 关联另一个对话；`role`、`mode`、`peer`（id/标题/new）、`project`。 |
| `collab_worker_create` | 经理 | 新建并关联员工，可同时派发第一轮。 |
| `collab_remote` | 任意 | 跨设备：`alias` 注册本端员工，`link` 关联远端设备/别名。 |
| `collab_dispatch` | 经理 | 派发一轮；`worker`、`task`、`acceptance`、`force`。 |
| `collab_report` | 员工 | 汇报本轮：`summary`、`status`、`details`、`next`。 |
| `collab_status` | 任意 | 查看协作状态、员工列表与 `delivery` 视图。 |
| `collab_configure` | 经理 | 设置员工的 agent 预设或模型；无参数时列出可用预设。 |
| `collab_project` | 经理 | 设置本项目共享的项目名。 |
| `collab_stage` | 经理 | 阶段队列：`add/list/start/complete/retry/remove/clear`。 |
| `collab_done` | 经理 | 结束一个员工（或 `all:true`）的协作。 |
| `collab_unlink` | 双方 | 解除关联；经理用 `worker`/`all`，员工解除自己。 |

### /collab 关键动作

| 子命令 | 关键动作 |
| --- | --- |
| `pair` | `code` / `join` / `status` / `rotate` / `unpair`；`join` 带 `code`、`transport`。 |
| `share` | `start` / `stop` / `list` / `status` / `remoteList` / `remoteRead` / `remoteSend`。 |
| `stage` | `add` / `list` / `start` / `complete` / `retry` / `remove` / `clear`；`complete` 可带 `verdict`、`note`、`summary`。 |
| `queue` | `add` / `start` / `pause` / `resume` / `reset` / `remove` / `clear` / `list`。 |
| `relay` | `get` / `test` / `set`（`mode` 取 `off`/`hub`/`ntfy`）。 |
| `language` | `zh`/`en`；切换生成消息语言并重载插件。 |
| 其他 | `tasks`、`status`、`link`、`create`、`manage`、`remote`、`project`、`configure`、`dispatch`、`done`、`unlink`；也接受 `--key value`。 |

### 返回关键字段

- `share.url`：分享地址（含 id 与 token）；另有 `share.id`、`share.token`、`share.mode`、`share.expiresAt`。
- `relayStatus`（`/collab relay get`）：中继模式、连接状态与限流信息（`rateLimitHits`、`rateLimitedUntil`、`pollIntervalMs`）。
- `delivery`（`collab_status` 每个员工）：`state`、`attempts`、`lastError`、`nextRetryAt`、`lastAttemptAt`。
- 配对：`transport`、`peer`、`workers`（每项 `alias`/`label`/`device`/`online`，空为 `[]`）。

### 约束与坑

- **经理和员工是两个独立会话**，工具按角色门控；不要在同一个对话里同时当经理和员工。
- 设置页默认只显示 **3 个控件**，更多设置在**高级区**；不要假设所有字段默认可见。
- **配对码 = 密钥**，拿到即可加入；怀疑泄露就 `/collab pair rotate`。`hubToken`、配对码、分享 token 都不要写进汇报或日志。
- **共享链接 = 凭据**：`view` 只读、`write` 可注入用户消息；按需最小权限发放，用完停止。内容流走 HTTP，仅局域网可达；跨网络需隧道并放行防火墙。
- 跨设备时员工在本机执行，文件**不共享**；用共同 git remote/网络盘，或在汇报里返回补丁/文本。
- **ntfy 是公共中继**：不加密、有配额与限流；不要传密钥/隐私，出现 429 时等待退避，必要时改用自建 hub；hub 令牌必须显式提供且足够长。
- 一个员工**同一时间只能等一轮**：上一轮未回报时不要重复 `collab_dispatch`；确需覆盖才用 `force:true` 并说明原因。
- 投递是 **at-least-once**，可能重复；按同一 `requestId` 防御。`delivery` 显示失败时如实告知用户，不要假装送达。
- 阶段 `complete` 前确认没有待回报轮次；被驳回阶段进入 `failed`，只有它能 `retry`。
- `temporary` 链接在 `collab_done` 后自动解绑；长期项目用 `permanent`。员工想换经理前先 `collab_unlink`。
- `/collab language` 会重载插件；界面文字跟随应用语言，生成消息跟随该配置。不要通过工具改插件源码，也不要伪造工具结果。

### 常见问题

- **找不到员工**：先 `collab_sessions` 找对话、`collab_status` 看关联；可能是临时链接已完成自动解绑，或远端别名未在经理端 `collab_remote({action:"link"})`。必要时 `collab_worker_create` 新建员工，或 `collab_link({ peer })` 重新关联。
- **配对搜不到**：确认同一局域网、防火墙放行、配对码仍有效；`/collab pair status` 看 `transport`/`peer`；局域网不通改用 `transport:"ntfy"`；`bad-code` 查字符，`not-found`/`timeout` 查网络与应答端，`http-error` 查 hub 地址/令牌；手动 hub 用 `127.0.0.1` 只对本机有效。
- **共享列表消失**：分享到期、被 `stop`、配对解除或对方重启后未重新 announce；`/collab share list` 看本机，`remoteList` 看配对端；跨网络时列表可能在但内容流不可达。
- **429**：ntfy 或 hub 限流。等待 `Retry-After`/退避窗口，查看 `relayStatus` 的 `rateLimitedUntil`；避免两端频繁重试，或改用自建 hub；不要把 429 当成成功。
- **回报没到经理**：查 `collab_status` 的 `pending.reported` 与 `delivery`，确认员工是否结束本轮或投递是否重试中；不要重复派发覆盖。
- **阶段无法 complete/retry**：先看是否有待回报轮次或已有 active 阶段；阶段视图的 `verdict`、`verdictNote`、`completedAt` 可帮助判断。
