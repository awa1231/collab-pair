# Collab Pair

> Cross-agent Agent Skill + DSH plugin — manager ↔ worker multi-conversation collaboration, pairing-code cross-device runs, sharing a single conversation, and stage progression.

[**GitHub**](https://github.com/awa1231/collab-pair) · [**npm**](https://www.npmjs.com/package/collab-pair) · [Give it a star ★](https://github.com/awa1231/collab-pair)

## Install

Collab Pair is one portable Agent Skill plus an optional DSH plugin. Install it where you work; the skill runs in any Agent Skills host, and the DSH plugin adds the collaboration runtime.

### Claude Code

Install the skill to `~/.claude/skills/collab-pair/` (or a project's `.claude/skills/collab-pair/`):

```bash
node skills/install-skill.mjs --target claude
```

Run this from the package or source root. Add `--project` for the project-local copy, or copy `skills/collab-pair/` by hand (see `Agent skill` below).

### Codex

Install the skill to `~/.codex/skills/collab-pair/` (or a project's `.codex/skills/collab-pair/`):

```bash
node skills/install-skill.mjs --target codex
```

Add `--project` for the project-local copy.

### DSH plugin

```bash
npm i -g collab-pair
dsh plugin add collab-pair
```

Or install `collab-pair` from the DSH plugin manager, refresh the page, and open **Settings → Collab To-do**. The plugin registers the bundled `collab-pair` Agent Skill automatically, so no separate skill install is needed. The settings UI ships English and Chinese and follows the app language. The published package contains **13 content files + package.json = 14 entries**, including `viewer.html`, `skills/collab-pair/SKILL.md`, and `skills/install-skill.mjs`; `check-pack` enforces that set.

> **Scope:** The Agent Skill and the shared-link HTTP API work in Claude Code, Codex, and any other Agent. Sections marked **[DSH plugin]** require DeepSeek Harness with this plugin installed; DSH adds the `collab_*` tools and `/collab` commands on top of the same skill.

## Read or write a shared conversation from any Agent (curl)

A shared DSH conversation is reachable over plain HTTP. The link created in DSH with `/collab share` or the Settings share card looks like `http://<host>:<port>/s/<id>?t=<token>` and works from Claude Code, Codex, or any shell — no plugin or account is required on the reading side.

Read incremental events:

```bash
curl "http://<host>:<port>/s/<id>/events?t=<token>&since=0&wait=0"
```

- The JSON contains `ok`, `events: [{ seq, at, role, text }]`, `next`, and `share: { mode, title, status }`; `mode` is `share.mode` (when a top-level `mode` is present it has the same value).
- Pass the previous response's `next` as `since`; `wait` is 0–20000 ms (0 returns immediately, larger values long-poll up to 20 s). Follow live with `since=<next>&wait=20000`.
- `events` contains only `seq > since`, ordered by `seq`; `next` is the newest available sequence. A 404 means the share was stopped, expired, or unknown, or the token is wrong — stop polling.

Send a message (write mode only):

```bash
curl -X POST "http://<host>:<port>/s/<id>/send" \
  -H "content-type: application/json" \
  -d '{"t":"<token>","text":"..."}'
```

- Success returns `{"ok":true,"queued":true}`. `view` mode returns 403 `read-only`; empty text 400; too many sends 429; expired/unknown/wrong-token links 404. The text is injected into the shared conversation as a user message.
- **Token = credential.** The link and request body carry it; never paste it into reports, logs, or public chats. The content stream is plain HTTP (LAN-only by default); across networks put it behind an HTTPS tunnel and open the firewall. From another machine use the peer's LAN IP, not `127.0.0.1`.

Share management stays in DSH (`/collab share start/stop/list/status`); see the share section below.

## Agent skill

Collab Pair is first a portable Agent Skill at `skills/collab-pair/SKILL.md` in the standard Agent Skills layout (only `name`, `description`, and `license` frontmatter). The same file ships with the DSH plugin: when the host exposes a skills service, the plugin registers it as `collab-pair`; when no skills service exists, registration is skipped and everything else works unchanged.

The skill is a compact operating manual for the plugin: when to use manager mode, how to pair devices, share a conversation, run stage acceptance and the conversation to-do queue, plus the tool/command quick reference and known pitfalls. It also documents the shared-link HTTP API from the section above, so any agent can read or write a shared conversation with `curl`. It is read-only guidance and does not change plugin behavior; goals, tasks, and acceptance still live in the manager conversation.

Manual copy and installer options:

```bash
mkdir -p ~/.claude/skills ~/.codex/skills
cp -R skills/collab-pair ~/.claude/skills/
cp -R skills/collab-pair ~/.codex/skills/
```

`--target claude,codex` installs both home directories; `--project` installs into the current directory's `.claude/skills/` and `.codex/skills/`; `--dest <skills-root>` installs into an explicit skills root; `--force` overwrites an existing copy — without it, an existing `collab-pair/` is skipped and reported. The installer has no dependencies and uses `os.homedir()` on Windows. In DSH, enable the plugin and the skill registers automatically.

### [DSH plugin] Manager ↔ worker model

One manager can run several workers, each with its own round counter:

```
Project manager (owns the goal, breakdown, acceptance)
   │  collab_dispatch(worker="A") — round N
   ▼
Worker A / Worker B / … (execute the task, then collab_report)
   │  the worker turn ends → the plugin captures report + final output
   ▼
Manager receives a collaboration report → next round for that worker, or collab_done
```

## [DSH plugin] Visual settings page

**Settings → Collab To-do**, top to bottom:

1. **Working conversation** — the conversation to act on (defaults to the open one).
2. **Current conversation · <title>** — this conversation's own links and status first:
   - Project manager: the workers it manages (state, round, current task, latest report, unlink) plus a form to link another worker.
   - Worker: its manager, current task, state, latest report, and a "Leave" action.
   - Not linked: the link form.
3. **All tasks** — a board across every collaboration, grouped by **project**. Each row shows the worker, round, **working state** (`Working` / `Waiting for report` / `Idle` / `Finished`), waiting time, current task, and latest report. Refresh re-reads it.
4. **Cross-device** — relay mode (off / self-hosted hub / free ntfy.sh), URL, room, token and device name; save/test, connection status, worker alias registration, and remote-worker linking.
5. **Stage queue** (manager only) — pick a worker, add a stage title/prompt/acceptance, then start it, complete it (auto-dispatches the next), or remove a pending one.
6. **Conversation to-do** (any other conversation) — pre-write a series of prompts; the first is sent when you press start, and the next is sent when the current turn ends. Pause, resume, or clear pending items.

Right-click a conversation in the sidebar and choose **Set as project manager (start)**: the plugin creates and links a starter worker, then sends that conversation a manager-mode instruction to create more workers itself and delegate the execution.

### [DSH plugin] Manager mode

Once a conversation is a manager, its prompt tells it to:

- create workers itself with `collab_worker_create` instead of waiting for the human to do it;
- delegate execution and keep its own context for reviewing reports and dispatching again — it should not spend a long turn doing a worker's job;
- confirm the project goal before creating workers and dispatching the first stage.

The manager card also shows the **project name** and lets you rename it.

The page now opens with a compact **three-step guide** and an expandable **Show details** section; the cross-device and all-tasks cards start collapsed and expand on demand, so the common path (pick a conversation → link / to-do → review) stays one glance away.

The header also has a **Message language** selector (中文 / English). It switches the generated collaboration messages; the page labels follow the app language.

The page only links, unlinks, and reports status. Goals, tasks, and acceptance stay in the manager conversation.

## [DSH plugin] Language

- The settings page follows the app language; English and Chinese ship in the package.
- Generated collaboration messages follow the `language` config (`zh` or `en`, default `zh`). Switch it in the page header (**Message language**) or with `/collab language en`. The command persists the config and reloads the plugin.
- Built-in title prefixes follow `language`: `【项目经理】`/`【员工】` for zh, `[Manager]`/`[Worker]` for en. Custom `prefixManager`/`prefixWorker` values override the defaults; switching language re-prefixes linked titles on reload.

## [DSH plugin] Report batching

When a manager has **more than one active worker**, reports are collected for `batchWindowSeconds` (default 30) or until `batchMaxReports` (default 6), then delivered as one digest sorted blocked → partial → done. A digest is only followed by the next digest after the manager finishes that turn, so a slow manager is not flooded. A manager with a single worker keeps immediate reports. Set `reportBatching: false` to always deliver one message per report.

## [DSH plugin] Unattended runs

Once a round is dispatched, the worker finishing wakes the manager automatically; the settings page does not need to stay open. For long projects:

- `autoNudge` (default on) wakes an idle manager when a worker makes no progress for `nudgeAfterMinutes` (default 20), up to `maxNudges` times (default 3), then leaves it to a human.
- A failed relay is queued in the persistent outbox and retried at 1s / 5s / 30s / 2m / 10m; after the fifth retry it is marked `failed` and surfaced in the `delivery` view.
- Links survive plugin reloads and DSH restarts; a cold session is resumed when it needs the next message.

Set `autoNudge: false` to disable reminders.

## [DSH plugin] Cross-device collaboration

DSH is local-first: the signed-in account identifies devices but does not relay messages between them, so the plugin ships a tiny relay hub and connects **out** to it. That works across networks with a tunnel, and no inbound port is needed on worker devices.

### Pairing code (1.8, recommended)

1. On device A, in the manager conversation: `/collab pair code` → a 12-character code such as `K7M2-9QX4-3F` (three groups; the last character is a checksum).
2. On device B, in the conversation that should reach A: `/collab pair join {"code":"K7M2-9QX4-3F"}`. Input tolerates spaces, hyphens, case, and `0`/`O`, `1`/`I`/`L`, `U`/`V` mix-ups.
3. A's workers now appear in B's remote-worker list; link or unlink one there, then dispatch/report works exactly like a local worker (including stage queue).

- **Transport modes:** `join` accepts `transport: "auto" | "lan" | "ntfy"`. `auto` (default) tries LAN first and then falls back to ntfy; `lan` never silently falls back (a missing peer fails); `ntfy` skips UDP entirely.
- **LAN first:** the hub is embedded and discovered by UDP broadcast on port **41234**; both devices must be on the same layer-2 network. The OS firewall may ask for permission on first use — allow it. The embedded hub listens on a dynamic local port.
- **Cross-network fallback:** ntfy.sh. Messages pass through a public server, are **not end-to-end encrypted**, and share the free quota (about 250 publishes/day/IP). The UI states this before enabling it.
- **The code is the credential:** anyone holding it can join. `/collab pair rotate` generates a new code and invalidates the old one immediately; `/collab pair unpair` disconnects.
- `/collab pair status` shows `transport`, `peer`, and `workers` (also mirrored as `peer.workers`). Each worker row is `{ alias, label, device, online }`; the same list is what the remote-worker card renders for link/unlink. An empty list is `[]`, never `undefined`.
- `join` failures carry a reason: `bad-code` (length/checksum), `not-found` (no matching device), `timeout` (discovery), `http-error` (the discovered hub rejected the request), `no-transport` (neither LAN nor ntfy is available for the requested mode).
- The manual hub setup below remains available as the **advanced** path (custom URL/token/room).

| `join` reason | Meaning |
| --- | --- |
| `bad-code` | malformed/length/checksum failure; check the 12 characters |
| `not-found` | no device advertises this code on the current network/topic |
| `timeout` | UDP discovery or the HTTP handshake did not complete in time |
| `http-error` | the discovered hub returned an error (token/room mismatch, blocked port) |
| `no-transport` | no usable transport: LAN did not answer and ntfy is unavailable/disabled |

### ntfy stability and limits

- **Polling rhythm:** an idle ntfy poll runs every **10 s** by default (`ntfyIdlePollMs`, clamped to 2000–60000 ms); when a poll returns messages it pulls the next batch immediately. Presence heartbeats are sent every **30 s**. Two paired devices on the same public IP double the request pressure.
- **429 backoff:** a 429 waits for `Retry-After` when present, otherwise backs off exponentially at 10 / 20 / 40 / 60 s (capped at 120 s). During the rate-limit window polls and presence are skipped; `relay get` exposes `rateLimitHits`, `rateLimitedUntil` (ISO or null) and `pollIntervalMs`.
- **Free-tier risks:** ntfy.sh is a public server, messages are **not encrypted**, and the free tier has quotas/rate limits. A **429** (and other HTTP failures) increases `consecutiveFailures` and is shown in the UI's relay status.
- **Self-test:** the live tests are skipped by default. Run the ordinary suite (the two ntfy tests show as skipped), or opt in explicitly:
  ```bash
  node --test --test-force-exit test/
  RUN_NTFY=1 node --test test/ntfy-optional.test.mjs
  ```
- **Delivery semantics:** cross-network delivery is **at-least-once** only; ntfy mode does **not** guarantee ordering or timeliness.

### Manual hub (advanced)

Run the hub on one machine or a small VPS. The token is now **mandatory and explicit**: pass a random secret of at least 8 characters (or set `COLLAB_HUB_TOKEN`); missing, empty, `"true"` or a shorter token prints usage and exits non-zero. The hub listens on `127.0.0.1` by default, prints only the **SHA-256 fingerprint** of the token (never the token itself), and logs its `instance` / `protocol: 2` at startup.

```bash
node node_modules/collab-pair/hub.js --port 8787 --token <long-random-secret>
# local-only by default; to accept other devices bind explicitly and put TLS in front:
node node_modules/collab-pair/hub.js --port 8787 --host 0.0.0.0 --token <long-random-secret>
cloudflared tunnel --url http://127.0.0.1:8787
```

On **both** devices, set the same `hubUrl`, `hubToken` and `hubRoom`, and a distinct `deviceName`:

```yaml
hubUrl: https://your-tunnel.example
hubRoom: my-project
hubToken: <the same secret>
deviceName: desktop   # or laptop
```

On the worker device, in the conversation that should work remotely:

```text
collab_remote({ action: "alias", alias: "frontend" })
```

On the manager device:

```text
collab_remote({ action: "link", device: "laptop", worker: "frontend", name: "前端" })
collab_dispatch({ worker: "前端", task: "…" })
```

The manager dispatches through the hub; the worker device prompts its local conversation, captures the final reply at turn end, and sends it back. `collab_done` / `collab_unlink` notify the remote device as well.

Security: the token is a shared secret for the room; anyone holding it can deliver prompts to devices in that room. Use a long random token, HTTPS (a tunnel), and a dedicated room. The hub keeps recent messages in memory only: **15 minutes / 1000 messages / 4 MB per room**, with a 256 KB per-request body limit (an oversized body returns **413**); it is not a durable queue. A hub restart or lost connection is detected by `instance`: the client re-aligns its cursor automatically after the hub comes back. **No manual cache clear or config change is needed.**

Delivery is **at-least-once, not exactly-once**. Both dispatch and report paths use a persistent outbox with retries at 1s / 5s / 30s / 2m / 10m; after the fifth retry an item is marked `failed`. Duplicate delivery is possible, so treat the same `requestId` defensively.

If a tunnel is inconvenient, choose **Free public relay (ntfy.sh)** in the Settings card: no account and no deployment. The topic is derived from room + token; messages go through ntfy.sh in 4 KB chunks (the free tier allows about 250 publishes per day per IP). Use a long random token; this is not end-to-end encrypted.

**`127.0.0.1` / `localhost` only works on the machine running the hub.** That is also the hub's default bind address: other devices cannot connect until you start it with `--host 0.0.0.0` (open the firewall port) or expose it through an HTTPS tunnel. LAN addresses are printed only when the hub is bound to `0.0.0.0`. Before relying on a relay, open `<hub-url>/v1/health` from the other device; it returns `{ ok, service, protocol, instance }` and no room count. Then press **Test connection** in the Settings card.

Cross-device checklist:

- the hub was started with an explicit token (≥ 8 chars) and, for other devices, `--host 0.0.0.0` plus HTTPS;
- the other device can open `<hub-url>/v1/health`;
- both devices use the same `hubRoom` and `hubToken`, with **distinct** `deviceName`s;
- the worker device registered its alias, and the manager linked that device + alias;
- remote workers run on their own machine, so files are **not** shared: use a common git remote or network drive, or ask the worker to return patches/text in its report.

## [DSH plugin] Share one conversation

Share one conversation as a web page; the viewer needs no account.

1. In the conversation to share: `/collab share {"action":"start","mode":"view"}` (use `"mode":"write"` to allow replies).
2. Open the returned `url`; it contains the share id and token. `/collab share {"action":"status","id":"…"}` / `list` show active shares and `expiresAt`.
3. `/collab share {"action":"stop","id":"…"}` ends it immediately; opening an expired link returns 404.

- **Modes:** `view` is read-only — `POST /s/:id/send` returns 403. `write` injects the posted text into the shared conversation as a user message (up to 30 sends/minute).
- **HTTP:** `GET /s/:id?t=…` serves `viewer.html`; `GET /s/:id/events?t=…&since=…&wait=…` returns `{ ok, events, next, share: { mode, … } }` (incremental; `wait` 0–20000 ms, default long-poll up to 20 s); `POST /s/:id/send` accepts `{ t, text }`. Any Agent can use this API with `curl` (see above).
- **Lifetime:** each share has a TTL (minimum 5 minutes) and keeps the latest 500 events; expired, unknown, or wrong-token links return 404.
- **Security:** the link is the credential. LAN links use plain HTTP; for access outside the LAN put the URL behind an HTTPS tunnel and treat it as a secret.

### [DSH plugin] Share with a paired device

Once two devices are paired (pairing code / relay), each side announces its active shares through `share:announce` when pairing is established, on start/stop, and every 60 s. The share panel then has two sections: shares on this device and shares from the paired device.

- Click a paired share to open it inside the plugin's embedded viewer; a write-mode share can send replies there. Local `remoteList` / `remoteRead` / `remoteSend` actions expose the same data to the model.
- The announce carries metadata plus the share `url` and `token`; the receiver stores them in local state, so only paired devices can see/open them. Announcements from unpaired devices are ignored.
- **Reachability limit:** only the list is relayed. Opening and streaming content goes directly over HTTP to the peer. Across networks without a tunnel/NAT path you can still see the list, but opening the share fails as unreachable — use the same LAN or an HTTPS tunnel.
- Read-only shares cannot send; `remoteSend` returns `read-only`. Unknown/expired shares return `expired`; timeouts and peer HTTP 5xx return `unreachable` instead of hanging.

## [DSH plugin] Stage queue

A human can pre-write several large stages for one worker; finishing one dispatches the next automatically.

- Add stages in the manager's **Stage queue** card, or with `collab_stage({ action: "add", worker, title, prompt, acceptance })`.
- `start` dispatches the first pending stage; when its acceptance passes, `complete` marks it done and dispatches the next pending stage in the same call.
- `complete` accepts an acceptance result: `verdict: "passed" | "rejected"` plus an optional `note`. The stage view then carries `verdict`, `verdictNote` and `completedAt`; a rejected stage becomes `failed` and can be retried with `retry` (retrying a non-failed stage is an error).
- A stage is a normal round: the worker reports as usual, and `complete` waits until no round is pending.
- The queue is stored on the worker link; `remove` deletes a pending stage, `clear` removes all pending stages.

## [DSH plugin] Conversation to-do queue

Any conversation, not only a manager, can have its own prompt queue:

- Add items in the **Conversation to-do** card, or `/collab queue {"action":"add","title":"…","prompt":"…"}`.
- `start` sends the first pending prompt as a normal user message; when that turn ends, the next pending prompt is sent automatically.
- `pause` stops auto-advance after the current turn, `resume` re-enables it and sends the next pending prompt when the queue is idle, and `clear` removes pending items.
- If a turn ends with an error/abort, that item is marked **failed** and auto-advance pauses; press **Reset queue** to return a stuck `sent` item to pending and retry.
- The queue is stored per conversation and survives plugin reloads.

## [DSH plugin] Projects

A project is the set of workers managed by one project-manager conversation. Different managers are different projects, so nothing mixes:

- On the first link the project name defaults to the manager conversation title (role prefix removed).
- Rename it in the manager card or with `collab_project({ name })` / `/collab project {"name":"…"}`; every worker of that manager follows the project.
- The board groups tasks by project (project name + manager).
- A worker belongs to exactly one project at a time; unlink it before linking it to another manager.

## [DSH plugin] Link modes

Each worker is linked in one of two modes:

- **Temporary** (default): `collab_done` unbinds the pair automatically — the link record is removed, the title prefix is cleared, and the worker can join another manager.
- **Permanent**: `collab_done` ends the current project but keeps the association — the prefix and record stay, the board shows the worker as finished, and you can dispatch again later or remove it with `collab_unlink`.

Choose the mode in the link form, or pass `mode` to `collab_link`.

## [DSH plugin] Title prefixes

Linking adds a prefix to both conversations and removes it when the link ends (or the last worker finishes):

- Manager: `【项目经理】<title>`
- Worker: `【员工】<title>`

The prefix text is configurable and can be turned off.

## [DSH plugin] Quick start

1. Open the conversation that should manage the project and say:

   > Link a worker. The goal is to finish XXX. Dispatch round one: …

   The model calls `collab_link({ peer: "new" })` and `collab_dispatch({ task: "…" })`.

2. Link a second worker the same way. With several workers, dispatch with `worker`:

   > Dispatch to worker B: … (worker="session-…")

3. Worker results come back automatically. Continue with `collab_dispatch`, or close that worker with `collab_done({ worker, summary })`.

For an existing conversation, call `collab_sessions` to get its id, then `collab_link({ peer: "<sessionId>" })`.

## [DSH plugin] Tools

| Tool | Role | Purpose |
| --- | --- | --- |
| `collab_sessions` | anyone | List recent conversations (id / title / activity / link state) |
| `collab_link` | anyone | Link a worker; `role=worker` makes the current conversation the worker; `peer="new"` creates one; `mode` picks temporary/permanent; `project` names the project |
| `collab_worker_create` | manager | Create a new worker conversation (name, preset/model), linked automatically; can dispatch the first round |
| `collab_remote` | anyone | Cross-device: `alias` registers this conversation on the worker device; `link` binds a remote device/alias on the manager device |
| `collab_stage` | manager | Stage queue: add/list/start/complete stages; `complete` dispatches the next one automatically; `list` rows include `summary` (empty string until finished) |
| `collab_dispatch` | manager | Dispatch one round; `worker` selects the worker (optional with a single worker), `acceptance` optional |
| `collab_report` | worker | Report `summary` / `status`(done\|partial\|blocked) / `details` / `next` |
| `collab_status` | anyone | A manager sees every worker's progress; a worker sees its manager and pending task; result includes the `delivery` view |
| `collab_configure` | manager | Set a worker's agent preset or model; without arguments it lists available presets |
| `collab_project` | manager | Set the project name shared by this manager's workers |
| `collab_done` | manager | Finish one worker (or `all=true`); temporary links unbind automatically |
| `collab_unlink` | both | Remove a link; a manager uses `worker` or `all`, a worker leaves its own |

`collab_status` and the tasks board now include a **`delivery` view** (`state` / `attempts` / `lastError` / `nextRetryAt` / `lastAttemptAt`), so “waiting for report” and “delivery unconfirmed” are distinguishable.

## [DSH plugin] `/collab` command

The settings page uses it; it can also be typed manually:

```
/collab tasks
/collab language en
/collab status
/collab link {"peer":"new"}
/collab link {"peer":"session-…"}
/collab project {"name":"…"}
/collab create {"name":"前端","preset":"standard"}
/collab remote {"action":"link","device":"laptop","worker":"frontend"}
/collab pair code
/collab pair join {"code":"K7M2-9QX4-3F"}
/collab pair status
/collab pair rotate
/collab pair unpair
/collab stage {"action":"add","title":"阶段一","prompt":"…"}
/collab queue {"action":"add","title":"第一步","prompt":"…"}
/collab relay {"action":"set","relayMode":"ntfy","hubRoom":"my-project","hubToken":"…"}
/collab configure {"worker":"session-…","preset":"ptc"}
/collab configure {"worker":"session-…","provider":"deepseek-account","model":"deepseek-flash"}
/collab dispatch {"worker":"session-…","task":"…","acceptance":"…"}
/collab done {"worker":"session-…","summary":"…"}
/collab done {"all":true,"summary":"…"}
/collab unlink {"worker":"session-…"}
/collab unlink {"all":true}
```

`--key value` flags are accepted too: `/collab link --peer new`. `/collab tasks` returns the board data (all links plus live state).

## [DSH plugin] Configuration

The `collab-pair` row in `cordis.patch.yml`:

`relayMode` is the canonical key (`off` / `hub` / `ntfy`). `/collab relay` accepts both `relayMode` and `mode`; `mode` is kept only as a compatibility alias.

```yaml
- id: collab-pair
  name: 'collab-pair'
  config:
    maxRounds: 0             # rounds per worker; 0 = unlimited
    maxRelayChars: 12000     # max characters of the worker's final output in a relay
    maxHistory: 20           # recent rounds kept per worker
    notifyWorkerOnDone: true # tell the worker to stop when the link is finished
    autoRelay: true          # false records the report without delivering it
    language: zh             # generated message language: zh | en
    autoNudge: true          # wake an idle manager when a worker stalls
    nudgeAfterMinutes: 20    # minutes of no progress before a reminder
    maxNudges: 3             # reminders per link before leaving it to a human
    reportBatching: true     # digest reports when a manager has several workers
    batchWindowSeconds: 30   # digest window
    batchMaxReports: 6       # flush early at this many reports
    hubUrl: ''               # relay base URL; empty = local-only
    hubRoom: 'default'
    hubToken: ''             # required for hub mode; >= 8 chars, never echoed back
    deviceName: ''           # defaults to the host name
    relayMode: 'off'         # canonical: off | hub | ntfy; /collab relay also accepts mode
    addPrefix: true          # add the title prefix to linked conversations
    prefixManager: '【项目经理】'
    prefixWorker: '【员工】'
```

## [DSH plugin] Persistence

One record per worker lives in `$DSH_HOME/storages/collab_pair.json` (storage-domain `collab_pair`, table `links`). Links survive plugin reloads and DSH restarts; without the storage service the plugin falls back to memory and `collab_status.storage` reports `memory`.

Cross-device delivery state also persists in the `collab_pair_remote` domain (`state` table): link outbox up to **20** items per link, remote outbox **20**, remote inbound **20**, and manager digest **50** items. All of it is pruned after **7 days** (`PERSISTED_TTL_MS`), and unfinished queues are restored at startup. The retry schedule is 1s / 5s / 30s / 2m / 10m; after the fifth retry the item is marked `failed`.

## [DSH plugin] Limits

- A worker conversation belongs to one collaboration at a time; a manager can own several workers.
- Rounds are unlimited by default (`maxRounds: 0`); set a positive number to cap each worker.
- A conversation cannot be both manager and worker.
- Cross-device runs require `hubUrl` + `hubToken` on both devices (the signed-in account is not a message relay).
- Hub request bodies are capped at 256 KB; an oversized body returns **413** (not 400).
- The hub rate-limits clients at about **120 requests/minute**; over the limit it returns **429**. `/v1/health` is public and not rate-limited.
- Delivery is **at-least-once**, not exactly-once: retries and reconnects can duplicate a message, so handle the same `requestId` defensively.
- Not implemented in 1.7.0: durable cross-device ack persistence, and splitting `index.js` into modules (planned for 1.8).
- `/v1/health` returns `{ ok, service, protocol, instance }`; it no longer exposes a room count.
- Worker conversations need a configured model (new conversations inherit the deployment default).
- Relayed results arrive as user messages in the manager conversation, with a report header and round marker. The generated text follows `language`; tool descriptions and internal error messages are Chinese in this release.
- With a PTC preset the worker calls `collab_report` inside `run_code`; the plugin still reads the structured report.
- A new worker has no title until its first message; the prefix is applied once the title exists.
- The board is a snapshot on Refresh (working state comes from the agent status at that moment). It does not poll, which keeps command records out of the session log.

---

# Collab Pair

> 跨端 Agent Skill + DSH 插件——经理↔员工多对话协作、配对码跨设备、共享单个对话、阶段推进。

[**GitHub**](https://github.com/awa1231/collab-pair) · [**npm**](https://www.npmjs.com/package/collab-pair) · [给个 Star ★](https://github.com/awa1231/collab-pair)

## 安装

Collab Pair = 一份可移植的 Agent Skill + 可选的 DSH 插件。按使用环境任选其一；技能可在任何支持 Agent Skills 的宿主中使用，DSH 插件额外提供协作运行时。

### Claude Code

安装到 `~/.claude/skills/collab-pair/`（或项目内 `.claude/skills/collab-pair/`）：

```bash
node skills/install-skill.mjs --target claude
```

在包或源码根目录执行。加 `--project` 安装到项目内，也可以手动复制 `skills/collab-pair/`（见下文 `智能体技能`）。

### Codex

安装到 `~/.codex/skills/collab-pair/`（或项目内 `.codex/skills/collab-pair/`）：

```bash
node skills/install-skill.mjs --target codex
```

加 `--project` 安装到项目内。

### DSH 插件

```bash
npm i -g collab-pair
dsh plugin add collab-pair
```

或在 DSH 的插件管理里用包名 `collab-pair` 安装。安装后刷新页面，在 **设置 → 协作待办** 打开。插件会自动注册内置的 `collab-pair` Agent Skill，无需再单独安装技能。界面中英文跟随应用语言。发布包含 **13 个内容文件 + package.json = 14 个条目**，其中包括共享对话用的 `viewer.html`、`skills/collab-pair/SKILL.md` 和 `skills/install-skill.mjs`；`check-pack` 会校验这个集合。

> **适用范围**：Agent Skill 与共享链接 HTTP 接口可在 Claude Code、Codex 及任意其他 Agent 中使用；标注 **[DSH 插件]** 的章节需要安装本插件的 DeepSeek Harness，DSH 在此基础上提供 `collab_*` 工具与 `/collab` 命令。

## 任意 Agent 用 curl 读写共享对话

DSH 中共享出来的对话可通过普通 HTTP 访问。在 DSH 里用 `/collab share` 或设置页分享卡片生成的链接形如 `http://<host>:<port>/s/<id>?t=<token>`；Claude Code、Codex 或任意 shell 无需插件和账号即可读写。

读取增量事件：

```bash
curl "http://<host>:<port>/s/<id>/events?t=<token>&since=0&wait=0"
```

- 返回 JSON 包含 `ok`、`events: [{ seq, at, role, text }]`、`next` 和 `share: { mode, title, status }`；`mode` 位于 `share.mode`（若顶层也返回 `mode`，值相同）。
- 上一次响应的 `next` 作为下一次的 `since`；`wait` 取 0–20000 ms（0 立即返回，数值越大越接近长轮询，最多 20 秒）。持续读取用 `since=<next>&wait=20000`。
- `events` 只包含 `seq > since` 的事件，按 `seq` 递增；`next` 是当前可用的最新序号。404 表示分享已停止、过期、未知或 token 错误，应停止轮询。

发送消息（仅 write 档）：

```bash
curl -X POST "http://<host>:<port>/s/<id>/send" \
  -H "content-type: application/json" \
  -d '{"t":"<token>","text":"..."}'
```

- 成功返回 `{"ok":true,"queued":true}`；`view` 档返回 403 `read-only`；空文本 400；发送过频 429；分享失效或 token 错误 404。写入的文字会作为用户消息注入被共享的对话。
- **token 即凭据**：链接和请求体里都带有它，不要写进汇报、日志或公开聊天。内容流是明文 HTTP（默认仅局域网可达）；跨网络请放在 HTTPS 隧道后并放行防火墙。从另一台机器访问时用对方的局域网 IP，而不是 `127.0.0.1`。

分享的创建、停止、TTL 与配对设备列表由 DSH 侧管理（`/collab share` 或设置页），详见下文的共享章节。

## 智能体技能

Collab Pair 首先是一份可移植的 Agent Skill：`skills/collab-pair/SKILL.md`，采用标准 Agent Skills 布局（frontmatter 只保留 `name`、`description`、`license`）。同一份文件随 DSH 插件发布：宿主提供技能服务时，插件会把它注册为 `collab-pair`；宿主没有技能服务时自动跳过注册，其余功能照常工作。

这份技能是本插件的精简操作手册：何时进入经理模式、如何跨设备配对、共享一个对话、阶段验收与对话待办，以及工具/命令速查和常见坑；它也记录了上面共享链接的 HTTP 接口，任何 Agent 都能用 `curl` 读写共享对话。技能只是只读指引，不改变插件行为；目标、任务和验收标准仍由项目经理对话掌握。

手动复制与安装脚本选项：

```bash
mkdir -p ~/.claude/skills ~/.codex/skills
cp -R skills/collab-pair ~/.claude/skills/
cp -R skills/collab-pair ~/.codex/skills/
```

`--target claude,codex` 同时安装到两个用户目录；`--project` 安装到当前目录的 `.claude/skills/` 与 `.codex/skills/`；`--dest <skills根目录>` 装到指定技能根目录；`--force` 覆盖已有副本——不加时已存在的 `collab-pair/` 会跳过并提示。安装脚本零依赖，Windows 下用 `os.homedir()` 定位用户目录。在 DSH 中装入并启用插件后会自动注册同一份技能。

### [DSH 插件] 经理 ↔ 员工模型

一个项目经理可以同时管理**多个员工**，每个员工各自跑自己的轮次：

```
项目经理（掌握目标、拆解、验收）
   │  collab_dispatch(worker="员工A") 派发第 N 轮
   ▼
员工A / 员工B / …（各自执行、collab_report 汇报）
   │  该员工本轮 turn 结束 → 插件抓取「汇报 + 最终产出」
   ▼
项目经理收到【协作回报】→ 决定该员工的下一轮，或 collab_done 收尾
```

## [DSH 插件] 可视化设置页

**设置 → 协作待办**，从上到下：

1. **工作会话**：选择要操作的对话（默认当前打开的对话）。
2. **当前会话 · <标题>**：先看**这个对话自己的**关联与状态。
   - 是项目经理：列出它管理的员工（状态、轮次、本轮任务、最近回报、解除），并可继续**关联员工**。
   - 是员工：显示项目经理、当前任务、状态与最近回报，可**退出协作**。
   - 无关联：直接显示关联表单。
3. **全部任务**：所有协作的任务看板，不限当前会话。每行显示员工、所属项目经理、第几轮、**工作状态**（`工作中` / `等待回报` / `空闲` / `已结束`）、等待时长、本轮任务、最近回报。点「刷新」重新读取。
4. **跨设备协作**：中继模式（关闭 / 自建 hub / 免费 ntfy.sh）、URL、房间、令牌、设备名；保存/测试、连接状态、员工别名注册、远端员工关联。
5. **阶段待办**（仅项目经理）：选员工，填标题/提示词/验收标准；可开始、完成并自动派发下一阶段、删除待开始阶段。
6. **对话待办**（其他任意对话）：预先写一串提示词；点开始发第一条，当前回合结束后自动发下一条。可暂停、恢复、清空待发。

在侧栏右键一个对话，选「设为项目经理并启动」：插件会新建并关联一个起始员工，然后给该对话发一条「项目经理模式」指令，让它自己创建更多员工并把执行工作派出去。

### [DSH 插件] 项目经理模式

对话成为项目经理后，提示词会要求它：

- 需要人干活时自己用 `collab_worker_create` 创建员工，不等待用户手动新建；
- 把执行交给员工，自己的上下文留给验收和继续派发——不要花长时间亲自做员工的活；
- 创建员工和派发第一阶段之前，先确认项目目标。

页面只做关联/解除和查看，不代填目标、任务、验收——这些交给项目经理对话。

页面顶部新增**三步上手**和可展开的**详细说明**；「跨设备协作」与「全部任务」默认收起，点「展开」再看，日常路径（选对话 → 关联/待办 → 验收）一眼可见。

## [DSH 插件] 中英文

- 设置页跟随应用语言，包内自带中文和英文。
- 对话里生成的消息由配置 `language` 决定（`zh` / `en`，默认 `zh`）。可在页面顶部「对话消息语言」切换，或用 `/collab language en`；命令会保存配置并重载插件。
- 内置标题前缀跟随 `language`：中文 `【项目经理】`/`【员工】`，英文 `[Manager]`/`[Worker]`。自定义 `prefixManager`/`prefixWorker` 会覆盖默认；切换语言后重载会自动把已关联对话改成对应前缀。

## [DSH 插件] 回报汇总

一个项目经理有**多个员工**时，回报会先在 `batchWindowSeconds`（默认 30 秒）内收集，或达到 `batchMaxReports`（默认 6 条）时合并成一条汇总，按「阻塞 → 部分完成 → 完成」排序。经理处理完当前汇总后才会发下一条，避免慢经理被刷爆；只有一个员工时仍即时回报。设 `reportBatching: false` 可恢复每条单独投递。

## [DSH 插件] 挂机运行

派发一轮后，员工完成会自动唤醒项目经理，设置页不需要一直开着。长时间项目还有：

- `autoNudge`（默认开启）：员工长时间无推进时唤醒空闲的项目经理，间隔 `nudgeAfterMinutes`（默认 20 分钟），最多 `maxNudges` 次（默认 3），之后留给人工处理。
- 回传失败会进入持久 outbox，按 1s / 5s / 30s / 2m / 10m 重试；第 5 次重试后标记 `failed`，并显示在 `delivery` 视图里。
- 关联在插件重载、DSH 重启后自动恢复；需要下一条消息时会恢复冷会话。

不需要提醒时设 `autoNudge: false`。

## [DSH 插件] 跨设备协作

DSH 是本地优先的：登录账号只用来识别设备，并不会在设备之间转发消息。所以插件自带一个很小的中继 hub，各设备**向外连接**它。配合内网穿透即可跨网络使用，员工设备不需要开放入站端口。

### 配对码（1.8，推荐）

1. 设备 A，在项目经理对话里：`/collab pair code` → 显示 12 位配对码，例如 `K7M2-9QX4-3F`（分 3 组，末位是校验位）。
2. 设备 B，在要访问 A 的对话里：`/collab pair join {"code":"K7M2-9QX4-3F"}`。输入容忍空格/连字符、大小写，以及 `0`/`O`、`1`/`I`/`L`、`U`/`V` 混淆。
3. A 的员工会出现在 B 的远端员工列表；在那里关联或解除，之后派发/回报与本机员工无差别（阶段队列同样适用）。

- **传输模式**：`join` 接受 `transport: "auto" | "lan" | "ntfy"`。`auto`（默认）先局域网、失败再回退 ntfy；`lan` 不会静默回退（没有对端就失败）；`ntfy` 完全跳过 UDP。
- **局域网优先**：hub 内嵌在插件里，通过 UDP 广播端口 **41234** 发现；两台设备需在同一二层网络。首次使用时系统防火墙可能弹窗，请允许；内嵌 hub 使用动态本地端口。
- **跨网络回退**：ntfy.sh。消息经过公共服务器，**不是端到端加密**，且有免费配额（约 250 次发布/IP/天）；启用前界面会明确提示。
- **码即密钥**：拿到码即可加入。`/collab pair rotate` 生成新码并立即使旧码失效；`/collab pair unpair` 断开配对。
- `/collab pair status` 显示 `transport`、`peer` 和 `workers`（同时镜像在 `peer.workers`）。每个员工行是 `{ alias, label, device, online }`，界面用它渲染远端员工列表并做关联/解除；空列表是 `[]`，不是 `undefined`。
- `join` 失败会返回原因：`bad-code`（长度/校验失败）、`not-found`（没有设备应答）、`timeout`（发现超时）、`http-error`（发现的 hub 拒绝请求）、`no-transport`（所选模式下局域网与 ntfy 都不可用）。
- 下面的手动 hub 配置仍然保留，作为**高级**路径（自定义 URL/token/room）。

| `join` 失败原因 | 含义 |
| --- | --- |
| `bad-code` | 格式/长度/校验位不通过，检查 12 位字符 |
| `not-found` | 当前网络/主题上没有设备应答这个码 |
| `timeout` | UDP 发现或 HTTP 握手超时 |
| `http-error` | 发现的 hub 返回错误（token/room 不匹配、端口被拦等） |
| `no-transport` | 没有可用传输：局域网无应答且 ntfy 不可用/被关闭 |

### ntfy 稳定性与限制

- **轮询节奏**：空闲 ntfy 轮询默认每 **10 秒**一次（`ntfyIdlePollMs`，夹在 2000–60000 ms）；一次拉取有消息就立即继续拉。presence 心跳每 **30 秒**发一次。配对的两台设备若在同一个公网 IP 下，请求压力会翻倍。
- **429 退避**：遇到 429 时优先按 `Retry-After` 等待；没有该头则按 10 / 20 / 40 / 60 秒指数退避（封顶 120 秒）。限流窗口内跳过轮询和 presence；`relay get` 暴露 `rateLimitHits`、`rateLimitedUntil`（ISO 或 null）和 `pollIntervalMs`。
- **免费档风险**：ntfy.sh 是公共服务器，消息**不加密**，免费档有配额/限流。出现 **429** 等 HTTP 失败时 `consecutiveFailures` 会增加，界面中继状态会显示连续失败。
- **如何自测**：网络用例默认跳过。普通全量会看到两条 ntfy 用例 skipped；要真连公网时显式打开：
  ```bash
  node --test --test-force-exit test/
  RUN_NTFY=1 node --test test/ntfy-optional.test.mjs
  ```
- **投递语义**：跨网络只保证 **at-least-once**；ntfy 模式**不保证送达顺序与时效**。

### 手动 hub（高级）

在一台机器或小 VPS 上启动 hub。**token 现在必须显式提供且至少 8 个字符**（或设置 `COLLAB_HUB_TOKEN`）：缺失、空字符串、`"true"` 或短于 8 位都会打印 usage 并非零退出。默认只绑定 `127.0.0.1`；启动日志只打印 token 的 **SHA-256 指纹**（不再打印原文），并打印 `instance` / `protocol: 2`。

```bash
node node_modules/collab-pair/hub.js --port 8787 --token <足够长的随机密钥>
# 默认只允许本机；要让其他设备连接，显式绑定并加 TLS：
node node_modules/collab-pair/hub.js --port 8787 --host 0.0.0.0 --token <足够长的随机密钥>
cloudflared tunnel --url http://127.0.0.1:8787
```

**两台设备**都配置相同的 `hubUrl`、`hubToken`、`hubRoom`，以及不同的 `deviceName`：

```yaml
hubUrl: https://your-tunnel.example
hubRoom: my-project
hubToken: <同一个密钥>
deviceName: desktop   # 另一台写 laptop
```

员工设备上，在要远程工作的对话里：

```text
collab_remote({ action: "alias", alias: "frontend" })
```

项目经理设备上：

```text
collab_remote({ action: "link", device: "laptop", worker: "frontend", name: "前端" })
collab_dispatch({ worker: "前端", task: "…" })
```

经理通过 hub 派发；员工设备在本机对话里执行，回合结束时抓取最终回复并发回。`collab_done` / `collab_unlink` 也会通知远端设备。

安全：token 是整个房间的共享密钥，持有它的人可以向该房间的设备投递提示词。请用足够长的随机 token、HTTPS（隧道）和专用房间。hub 只在内存里保留最近消息：**15 分钟 / 每房间 1000 条 / 4 MB**，单次请求体上限 256 KB（超限返回 **413**），不是持久队列。hub 重启或失联会通过 `instance` 检测，客户端自动重新对齐游标，**无需人工清缓存或改配置**。

投递语义是 **at-least-once（至少一次），不是 exactly-once**：派发与回报都走持久 outbox，按 1s / 5s / 30s / 2m / 10m 重试，第 5 次重试后标记 `failed`；因此可能重复投递，请按同一个 `requestId` 做防御。

如果内网穿透不方便，可在设置卡片里选 **免费公共中继（ntfy.sh）**：不用账号、不用部署。topic 由 room + token 派生；消息以 4 KB 分片经过 ntfy.sh（免费额度约每 IP 每天 250 次发布）。请用足够长的随机 token；这不是端到端加密。

**`127.0.0.1` / `localhost` 只对运行 hub 的那台机器有效，这也是 hub 的默认绑定地址。** 其他设备要连接时，必须显式用 `--host 0.0.0.0` 启动（并放行防火墙端口），或通过 HTTPS 隧道暴露；只有绑定 `0.0.0.0` 时才会打印局域网地址。正式使用前，从另一台设备打开 `<hub 地址>/v1/health`；它返回 `{ ok, service, protocol, instance }`，不再返回房间数。然后在设置卡片里点「测试连接」。

跨设备检查清单：

- hub 用显式 token（≥ 8 位）启动；其他设备需要 `--host 0.0.0.0` + HTTPS；
- 另一台设备能打开 `<hub 地址>/v1/health`；
- 两台设备的 `hubRoom`、`hubToken` 相同，`deviceName` **不同**；
- 员工设备已注册别名，经理设备关联了该设备 + 别名；
- 远程员工在各自机器上执行，**文件不共享**：用共同的 git remote 或网络盘，或让员工在回报里给出 patch/文本。

## [DSH 插件] 共享单个对话

把一个对话共享成网页，对方无需账号即可打开。

1. 在要共享的对话里：`/collab share {"action":"start","mode":"view"}`（要允许回复则用 `"mode":"write"`）。
2. 打开返回的 `url`；链接内含分享 id 和 token。`/collab share {"action":"status","id":"…"}` / `list` 可查看当前分享与 `expiresAt`。
3. `/collab share {"action":"stop","id":"…"}` 立即停止；过期链接返回 404。

- **模式**：`view` 只读，`POST /s/:id/send` 返回 403；`write` 会把提交的文本作为用户消息注入被共享的对话（每分钟最多 30 次）。
- **HTTP**：`GET /s/:id?t=…` 返回 `viewer.html`；`GET /s/:id/events?t=…&since=…&wait=…` 返回 `{ ok, events, next, share: { mode, … } }`（增量；`wait` 0–20000 ms，默认无新消息时长轮询最多 20 秒）；`POST /s/:id/send` 接收 `{ t, text }`。任意 Agent 都可以用 `curl` 调用（见上文）。
- **有效期**：每个分享有 TTL（最短 5 分钟），只保留最近 500 条事件；过期、未知或 token 错误都返回 404。
- **安全**：链接就是凭据。局域网内是明文 HTTP；要从公网访问，请放在 HTTPS 隧道后，并把链接当作秘密。

### [DSH 插件] 与已配对设备共享

两台设备完成配对（配对码/中继）后，双方会在配对建立、分享 start/stop，以及每 60 秒心跳时通过 `share:announce` 广播自己的分享。设置页的分享面板会分成两段：本机分享、已配对设备的分享。

- 点开对方分享会在插件内嵌视图里打开；可写分享可以直接回话。模型侧对应 `remoteList` / `remoteRead` / `remoteSend` 三个动作。
- announce 携带分享元数据、`url` 和 `token`，接收方存在本地 state；只接受**已配对设备**的 announce，未配对来源会被忽略。
- **可达性限制**：中继只传列表，打开和内容流是直接走 HTTP 到对方。跨网络且没有隧道/NAT 通路时，列表仍可见，但打开会报 `unreachable`；需要同局域网或 HTTPS 隧道。
- 只读分享不能发送，`remoteSend` 返回 `read-only`；未知/过期分享返回 `expired`，超时和对端 HTTP 5xx 返回 `unreachable`，不会一直挂住。

## [DSH 插件] 阶段队列

人可以给同一个员工预先写好多个大阶段；完成一个阶段后自动派发下一个。

- 在项目经理卡片的「阶段队列」里添加，或用 `collab_stage({ action: "add", worker, title, prompt, acceptance })`。
- `start` 派发第一个待开始阶段；验收通过后 `complete` 标记完成，并在同一次调用里自动派发下一个待开始阶段。
- `complete` 支持验收结论：`verdict: "passed" | "rejected"`，以及可选 `note`。阶段视图会带 `verdict`、`verdictNote`、`completedAt`；打回后阶段变为 `failed`，可用 `retry` 重试（对非 failed 阶段调 retry 会报错）。
- 阶段本质就是普通的一轮：员工照常回报；仍有轮次在等待回报时，`complete` 会拒绝。
- 队列保存在员工关联上；`remove` 删除待开始阶段，`clear` 清空所有待开始阶段。

## [DSH 插件] 对话待办队列

任意对话（不只是项目经理）都可以有自己的提示词队列：

- 在「对话待办」卡片里添加，或 `/collab queue {"action":"add","title":"…","prompt":"…"}`。
- `start` 把第一条待发提示词作为普通用户消息发进去；该回合结束后，自动发送下一条。
- `pause` 在当前回合后停止自动连发，`resume` 恢复并在队列空闲时发送下一条，`clear` 清空待发。
- 如果某轮以错误/中止结束，该条会标记为 **失败** 并暂停自动连发；点「重置队列」可把卡在 `sent` 的条目退回待发并重试。
- 队列按对话保存，插件重载后仍在。

## [DSH 插件] 项目

一个项目就是「一个项目经理对话所管理的员工集合」。不同项目经理就是不同项目，互不混淆：

- 第一次关联时，项目名默认取项目经理对话的标题（去掉角色前缀）。
- 可在项目经理卡片里改名，或用 `collab_project({ name })` / `/collab project {"name":"…"}`；该经理的所有员工会一起归到新项目名。
- 看板按项目分组（项目名 + 项目经理）。
- 一个员工同一时间只属于一个项目；要换项目经理，先解除原关联。

## [DSH 插件] 关联模式

每个员工关联时选择一种模式：

- **临时**（默认）：`collab_done` 后自动解绑——关联记录删除、标题前缀去掉，员工可以再加入其他项目经理。
- **永久**：`collab_done` 只结束当前项目，关联保留——前缀和记录都在，看板显示已结束，之后可以继续派发，直到手动 `collab_unlink`。

在关联表单里选择，或给 `collab_link` 传 `mode`。

## [DSH 插件] 标题前缀

关联时自动给两个对话加前缀，解除（或最后一个员工结束时）自动去掉：

- 项目经理：`【项目经理】对话标题`
- 员工：`【员工】对话标题`

可在配置里改文字或关掉（见下）。

## [DSH 插件] 快速开始

1. 打开一个对话作为项目经理，对它说：
   > 关联一个员工，目标是把 XXX 做完，先派发第一轮：……
   模型会 `collab_link({ peer: "new" })` + `collab_dispatch({ task: "…" })`。
2. 再关联第二个员工时，同一句即可；派发时用 `worker` 指定是谁：

   > 给员工 B 派发：……（worker="session-…"）
3. 员工完成后产出自动回传，项目经理继续或 `collab_done({ worker, summary })` 收尾。

已有对话：先 `collab_sessions` 拿到 sessionId，再 `collab_link({ peer: "<sessionId>" })`。

## [DSH 插件] 工具

| 工具 | 角色 | 作用 |
| --- | --- | --- |
| `collab_sessions` | 任何人 | 列出最近对话（id / 标题 / 活跃 / 是否已关联） |
| `collab_link` | 任何人 | 关联员工；`role=worker` 表示当前对话成为对方的员工；`peer="new"` 新建；`mode` 选临时/永久；`project` 指定项目名 |
| `collab_worker_create` | 项目经理 | 新建员工对话（可命名、设预设/模型），默认自动关联，可顺便派发第一轮 |
| `collab_remote` | 任何人 | 跨设备：员工设备用 `alias` 注册对话；经理设备用 `link` 绑定远端设备/别名 |
| `collab_stage` | 项目经理 | 阶段队列：add/list/start/complete；`complete` 会自动派发下一阶段；`list` 返回的每个阶段带 `summary`（未完成为空字符串） |
| `collab_dispatch` | 项目经理 | 派发一轮；`worker` 指定员工（只有一个时可省略），`acceptance` 可选 |
| `collab_report` | 员工 | 汇报 `summary` / `status`(done\|partial\|blocked) / `details` / `next` |
| `collab_status` | 任何人 | 经理看所有员工进度；员工看自己的经理与待办；返回里带 `delivery` 投递视图 |
| `collab_configure` | 项目经理 | 设置某个员工的 agent 预设或模型；不传参数时列出可用预设 |
| `collab_project` | 项目经理 | 设置该经理的员工所属的项目名 |
| `collab_done` | 项目经理 | 结束某个员工；临时关联会自动解绑；`all=true` 结束全部 |
| `collab_unlink` | 双方 | 删除关联；经理用 `worker` 或 `all`，员工解除自己 |

`collab_status` 与任务看板现在都带 **`delivery` 投递视图**（`state` / `attempts` / `lastError` / `nextRetryAt` / `lastAttemptAt`），可以区分「等待回报」和「投递未确认」。

## [DSH 插件] `/collab` 命令

设置页通过它操作，也可以手动输入：

```
/collab tasks
/collab language en
/collab status
/collab link {"peer":"new"}
/collab link {"peer":"session-…"}
/collab project {"name":"…"}
/collab create {"name":"前端","preset":"standard"}
/collab remote {"action":"link","device":"laptop","worker":"frontend"}
/collab pair code
/collab pair join {"code":"K7M2-9QX4-3F"}
/collab pair status
/collab pair rotate
/collab pair unpair
/collab stage {"action":"add","title":"阶段一","prompt":"…"}
/collab queue {"action":"add","title":"第一步","prompt":"…"}
/collab relay {"action":"set","relayMode":"ntfy","hubRoom":"my-project","hubToken":"…"}
/collab configure {"worker":"session-…","preset":"ptc"}
/collab configure {"worker":"session-…","provider":"deepseek-account","model":"deepseek-flash"}
/collab dispatch {"worker":"session-…","task":"…","acceptance":"…"}
/collab done {"worker":"session-…","summary":"…"}
/collab done {"all":true,"summary":"…"}
/collab unlink {"worker":"session-…"}
/collab unlink {"all":true}
```

也支持 `--key value`：`/collab link --peer new`。`/collab tasks` 返回看板数据（所有关联 + 运行状态）。

## [DSH 插件] 配置

`cordis.patch.yml` 的 `collab-pair` 行：

`relayMode` 是规范键（`off` / `hub` / `ntfy`）；`/collab relay` 同时接受 `relayMode` 与 `mode`，其中 `mode` 仅作兼容别名保留。

```yaml
- id: collab-pair
  name: 'collab-pair'
  config:
    maxRounds: 0             # 每个员工最多派发多少轮；0 = 不限制
    maxRelayChars: 12000     # 回传时最终产出的最大字符数
    maxHistory: 20           # 每个员工保留的最近轮次
    notifyWorkerOnDone: true # done 时通知员工停止
    autoRelay: true          # false 时只记录、不自动投递
    language: zh             # 生成消息的语言：zh / en
    autoNudge: true          # 员工停滞时唤醒空闲的项目经理
    nudgeAfterMinutes: 20    # 多久无推进后提醒（分钟）
    maxNudges: 3             # 每条关联最多提醒几次
    reportBatching: true     # 多员工时合并回报
    batchWindowSeconds: 30   # 汇总窗口
    batchMaxReports: 6       # 达到条数提前汇总
    hubUrl: ''               # 中继地址；留空 = 只用本机
    hubRoom: 'default'
    hubToken: ''             # hub 模式必填；≥ 8 位，不会回显
    deviceName: ''           # 默认取主机名
    relayMode: 'off'         # 规范键：off | hub | ntfy；/collab relay 也接受 mode 别名
    addPrefix: true          # 是否给关联对话加标题前缀
    prefixManager: '【项目经理】'
    prefixWorker: '【员工】'
```

## [DSH 插件] 持久化

每个员工一条记录，存在 `$DSH_HOME/storages/collab_pair.json`（storage-domain 的 `collab_pair` 域，表 `links`）。插件重载、DSH 重启后自动恢复；存储不可用时退回内存模式，`collab_status` 的 `storage` 字段会显示 `memory`。

跨设备投递状态也持久化在 `collab_pair_remote` 域（`state` 表）：每个 link 的 outbox 上限 **20**、远端 outbox **20**、remote inbound **20**、manager digest **50**；统一 **7 天 TTL**（`PERSISTED_TTL_MS`），未完成队列在启动时恢复。重试间隔为 1s / 5s / 30s / 2m / 10m，第 5 次重试后标记 `failed`。

## [DSH 插件] 限制

- 员工对话同时只能属于一个协作；项目经理可以关联多个员工。
- 默认不限制轮次（`maxRounds: 0`）；填正数才会给每个员工设上限。
- 一个对话不能同时是项目经理和员工。
- 跨设备需要两台设备都配置 `hubUrl` + `hubToken`（登录账号本身不转发消息）。
- hub 请求体上限 256 KB，超限返回 **413**（不是 400）。
- hub 有限流，约 **120 请求/分钟**，超限返回 **429**；`/v1/health` 公开且不限流。
- 投递语义是 **at-least-once（至少一次），不是 exactly-once**：重试/重连可能重复投递，请按同一个 `requestId` 防御。
- 1.7.0 未实现：跨设备 ack 持久化；`index.js` 模块化拆分（列入 1.8）。
- `/v1/health` 返回 `{ ok, service, protocol, instance }`，不再返回房间数。
- 员工对话需要已配置模型（新建对话继承部署默认模型）。
- 回传以用户消息形式进入项目经理对话（带【协作回报】标题与轮次标记）。生成文本跟随 `language`；工具描述与内部错误信息本版本仍为中文。
- 员工用 PTC 预设时 `collab_report` 会在 `run_code` 里调用，插件仍能读到结构化汇报。
- 新建员工在产生第一条消息前没有标题，前缀会在它第一轮结束拿到标题后补上。
- 看板是点「刷新」时的快照（`工作中`/`等待回报` 来自当时的 agent 状态），不做轮询，避免往会话日志里反复写命令记录。
