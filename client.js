window.__ModuleLoader__.load({
  id: 'dsh-collab-pair',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'collab-pair'

    /** A board snapshot older than this is surfaced as possibly stale. */
    const BOARD_STALE_MS = 60000
    /** Remote share list refreshes this often while the settings page is open. */
    const REMOTE_LIST_POLL_MS = 15000
    /** The in-card remote conversation pulls increments this often while open. */
    const REMOTE_VIEW_POLL_MS = 3000

    /** From this many consecutive relay failures on, the relay is shown as reconnecting. */
    const RELAY_FAILURE_THRESHOLD = 3

    /** Crockford base32: no I, L, O or U, so look-alikes fold onto one character. */
    const PAIR_CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
    const PAIR_CODE_LENGTH = 12
    const PAIR_POLL_MS = 3000
    const PAIR_POLL_LIMIT = 20

    /**
     * Uppercase, drop separators, fold the Crockford look-alikes (O to 0, I/L to 1, U to V),
     * then keep only alphabet characters. Idempotent: safe on typed or pasted text.
     */
    function normalizePairCode(value) {
      if (typeof value !== 'string') return ''
      return value
        .toUpperCase()
        .replace(/[^0-9A-Z]/g, '')
        .replace(/O/g, '0')
        .replace(/[IL]/g, '1')
        .replace(/U/g, 'V')
        .split('')
        .filter((char) => PAIR_CODE_ALPHABET.includes(char))
        .join('')
        .slice(0, PAIR_CODE_LENGTH)
    }

    /** Render a code as XXXX-XXXX-XXXX (accepts raw or already-normalized input). */
    function formatPairCode(value) {
      const code = normalizePairCode(value)
      const groups = []
      for (let index = 0; index < code.length; index += 4) groups.push(code.slice(index, index + 4))
      return groups.join('-')
    }

    const MESSAGES = {
      zh: {
        nav: '协作待办',
        title: '协作待办',
        intro: '把对话组织成协作网络：项目经理自主创建员工、派发任务并验收回报；也可以给任意对话预设一串提示词，完成一轮自动发下一条。核心是协作，待办队列用来把长流程串起来。',
        guideTitle: '三步上手',
        guideStep1: '选择要操作的对话（默认当前打开的对话）。',
        guideStep2: '要协作：在「当前会话」关联员工，或右键对话选「设为项目经理并启动」，让经理自己建员工、派任务、验收。',
        guideStep3: '要串任务：在下方「对话待办」写好提示词，点「发送下一条」，每轮结束自动发下一条。',
        guideMore: '查看详细说明',
        guideLess: '收起详细说明',
        guideDetail: [
          '① 关联员工',
          '• 在「当前会话」选择员工对话后点「关联」；只有一个员工时 worker 可省略。',
          '• 想新建：填名字后点「新建员工」。',
          '• 右键侧栏对话 →「设为项目经理并启动」：自动建一个起始员工，并让该对话自己继续建员工。',
          '',
          '② 项目经理怎么用',
          '• 在经理对话里说清目标；经理会用 collab_worker_create 建人、collab_dispatch 派任务。',
          '• 员工每轮结束会自动回传【协作回报】；验收后继续派发，或 collab_done 收尾。',
          '• 多个员工的回报会在窗口内合并成一条汇总（默认 30 秒），单个员工仍即时回报，避免经理上下文被刷爆。',
          '• 不要让经理自己埋头干活，上下文留给验收和继续派发。',
          '',
          '③ 对话待办（自动连发）',
          '• 普通对话可用：写多条提示词，点「发送下一条」。',
          '• 当前回合结束后自动发下一条；可暂停/恢复/清空。',
          '• 失败/中止会标红并暂停；点「重置队列」把卡住的条目退回待发。',
          '',
          '④ 阶段待办（项目经理）',
          '• 给某个员工预写多个大阶段；点「开始」，验收后「完成并发下一阶段」。',
          '• 阶段是派给员工的；对话待办是发给当前对话自己的。',
          '',
          '⑤ 跨设备',
          '• 自建 hub：在 hub 机器运行 node hub.js --port 8787 --token <自拟密钥>；密钥由你自己生成、至少 8 位，两台设备填同一个。缺 token、空、写成 true 或短于 8 位，hub 都会打印用法并以非零退出。',
          '• hub 缺省只监听 127.0.0.1（仅本机可达）；跨设备启动时必须显式加 --host 0.0.0.0，并自行在外层加 HTTPS 隧道。',
          '• 启动日志只打印密钥的 sha256 指纹（前 8 位），不打印原文——不需要从启动日志里复制任何东西。',
          '• hub 重启后客户端会按 instance 自动重新对齐，不需要清缓存或改游标。',
          '• 免费 ntfy：两台设备填同一个 room + 长 token，免部署；消息经公共服务器。',
          '• 员工设备注册别名；经理设备填设备名+别名关联；点「测试连接」。',
          '• 远程员工文件不共享：用共同 git remote/网络盘，或让员工回报 patch。',
          '',
          '⑥ 语言与前缀',
          '• 页面顶部切换消息语言；中文前缀【项目经理】/【员工】，英文 [Manager]/[Worker]。',
        ].join('\n'),
        summaryExpand: '展开',
        summaryCollapse: '收起',
        workSession: '工作会话',
        workSessionHint: '选择要操作的对话。建立关联时，它就是项目经理对话。',
        messageLanguage: '对话消息语言',
        langZh: '中文',
        langEn: 'English',
        languageChanged: '消息语言已切换，正在重新加载…',
        languageNotSaved: '语言未保存：请手动修改 cordis.patch.yml 里的 language。',
        noSessions: '还没有可用的对话，请先在左侧新建一个对话。',
        loading: '读取中…',
        refresh: '刷新',
        busy: '处理中…',
        boardTitle: '全部任务',
        boardSummary: '{active} 进行中 / 共 {total}',
        boardReadAt: '读取于 {time}',
        boardReadAtStale: '读取于 {time} · 可能过期',
        boardGroupManagerLine: '项目经理：{manager}',
        noTasks: '还没有任何协作任务。',
        currentTitle: '当前会话',
        linkTitle: '关联员工',
        peer: '员工对话',
        peerNew: '新建一个员工对话',
        link: '关联',
        linkMode: '关联模式',
        modeTemporary: '临时关联（完成即解绑）',
        modePermanent: '永久关联（直到手动解除）',
        modeTempShort: '临时',
        modePermShort: '永久',
        projectLine: '项目：{project}',
        remoteLabel: '远程',
        starLabel: '在 GitHub 上给个 Star ★',
        projectUnnamed: '未命名项目',
        projectSave: '保存项目名',
        projectSaved: '项目名已更新',
        linkDone: '已关联员工。接下来在项目经理对话里派发任务。',
        workerPrefixHint: '关联后两个对话的标题会自动加上【项目经理】/【员工】前缀，解除时自动去掉。',
        managerTitle: '项目经理',
        workerTitle: '员工',
        workerHint: '这个对话是员工角色；项目目标与验收由项目经理掌握。',
        leave: '退出协作',
        confirmLeave: '退出这个协作？',
        round: '第',
        roundUnit: '轮',
        waited: '已等待 {time}',
        runningNow: '工作中',
        waiting: '等待回报',
        idle: '空闲',
        finished: '已结束',
        noWorkers: '还没有关联员工。',
        reportLine: '最近回报：{status}',
        reportLineSummary: '最近回报：{status} · {summary}',
        reminder: '已提醒 {count}/{max}',
        unlink: '解除',
        confirmUnlink: '解除与该员工的协作关联？',
        removeDone: '已解除关联。',
        statusDone: '完成',
        statusPartial: '部分完成',
        statusBlocked: '受阻',
        statusUnreported: '未显式汇报',
        deliveryPending: '投递中（第 {attempts} 次尝试）',
        deliveryFailed: '投递失败：{detail}',
        deliveryNoDetail: '投递失败（无错误详情）',
        seconds: '{count} 秒',
        minutes: '{count} 分钟',
        hours: '{count} 小时',
        relayTitle: '跨设备协作',
        relayIntro: '把员工对话搬到另一台设备：ntfy.sh 免费、免部署，但消息经过公共服务器，token 只用于派生私有 topic；自建 hub 更私密。两台设备填同一个令牌、至少 8 位；hub 重启后客户端会按 instance 自动重新对齐，无需手动处理。',
        relayModeLabel: '中继模式',
        relayOff: '关闭',
        relayHub: '自建 hub',
        relayNtfy: '免费公共中继 ntfy.sh',
        relayOffHint: '关闭后不再轮询中继，令牌会保留，切回时无需重填。',
        relayOffNoData: '未启用中继，无轮询数据',
        pairTitle: '跨设备配对',
        pairSummaryIdle: '未配对',
        pairSummaryWaiting: '未配对 · 已生成配对码',
        pairSummaryPaired: '已配对：{device} · {transport}',
        pairConnected: '已配对',
        pairTransportLan: '局域网直连',
        pairTransportNtfy: '公共中继',
        pairTransportOff: '未连接',
        pairGenerate: '生成配对码',
        pairGenerating: '正在生成…',
        pairCodeLabel: '配对码',
        pairCodeHint: '同一局域网内输入此码即可连接；跨网络请打开公共中继。',
        pairAddressLine: '本机地址 {address} · 端口 {port}',
        pairCopyCode: '复制',
        pairCopied: '已复制',
        pairCopyFailed: '复制失败，请手动选中后复制。',
        pairJoinLabel: '输入配对码',
        pairJoinPlaceholder: 'XXXX-XXXX-XXXX',
        pairJoin: '连接',
        pairJoining: '正在搜索对方设备…',
        pairJoinTooShort: '配对码是 12 位（XXXX-XXXX-XXXX）。',
        pairJoinDone: '已配对，对方的员工已全部可见。',
        pairRegenerate: '重新生成（旧码立即失效）',
        pairConfirmRotate: '重新生成后旧配对码立即失效，继续？',
        pairRotated: '已生成新的配对码，旧码已失效。',
        pairRefresh: '刷新状态',
        pairWaitingHint: '等待对方输入配对码…',
        pairUnpair: '解除配对',
        pairConfirmUnpair: '解除与该设备的配对？',
        pairUnpaired: '已解除配对。',
        pairPeerDevice: '对方设备 {device}',
        pairPeerAddress: '地址 {address}:{port}',
        pairWorkersTitle: '远端员工',
        pairWorkersEmpty: '对方还没有注册员工别名。在对方的员工设备上打开设置页，用「本机别名」把对话注册成员工即可。',
        pairWorkerOnline: '在线',
        pairWorkerOffline: '离线',
        pairWorkerUnknown: '状态未知',
        pairWorkerLinked: '已关联',
        pairWorkerLink: '关联',
        pairWorkerUnlink: '解除',
        pairNtfyToggle: '跨网络时使用公共中继（ntfy）',
        pairNtfyHint: '公共中继不加密，长报告可能丢失；仅作兜底。',
        pairNtfyUnavailable: '当前版本不支持公共中继。',
        pairFailBadCode: '配对码无效，请核对后重试。',
        pairFailNotFound: '没有找到对方设备：可能不在同一局域网，或对方已重新生成配对码。',
        pairFailTimeout: '连接超时：检查两台设备是否在同一局域网，或打开公共中继。',
        pairFailHttp: '连接失败（传输错误），请稍后重试。',
        pairFailUnknown: '配对失败：{detail}',
        pairUnavailable: '配对服务不可用（当前宿主版本没有 /collab pair）；仍可使用下面的「高级设置」手动配置中继。',
        advancedOpen: '高级设置（手动 hub / ntfy）',
        advancedHide: '收起高级设置',
        simpleIntro: '把对话变成协作：关联员工、派任务、验收回报。',
        simpleRoleManager: '我是经理',
        simpleRoleWorker: '我是员工',
        simpleRoleNone: '未参与协作',
        simpleStatusLine: '{role} · 当前会话：{title}',
        simpleRelayRateLimited: ' · 中继限流中',
        simpleActionLink: '关联员工',
        simpleActionDispatch: '派发任务',
        simpleActionReview: '验收回报',
        simpleActionView: '查看本轮',
        simplePairEntry: '配对',
        simplePairConnected: '已连接 {device}',
        simpleMore: '更多设置',
        simpleBack: '回到简洁视图',
        shareTitle: '共享对话',
        shareNew: '新建共享',
        shareModeLabel: '模式',
        shareModeRead: '只读',
        shareModeSend: '可发送',
        shareTtlLabel: '有效期',
        shareTtl1h: '1 小时',
        shareTtl24h: '24 小时',
        shareTtl7d: '7 天',
        shareEmpty: '还没有共享；点击新建，把链接发给另一台设备。',
        shareCopy: '复制',
        shareStop: '停止',
        shareViewers: '查看者 {count}',
        shareExpires: '有效期至 {time}',
        shareCopied: '链接已复制',
        shareStarted: '共享已创建，链接已复制。',
        shareStopped: '共享已停止。',
        shareUnavailable: '共享服务不可用（当前版本没有 /collab share）。',
        shareNoUrl: '已创建，但没有返回链接。',
        shareMineTitle: '我共享出去的',
        shareRemoteTitle: '对方共享给我的（{device}）',
        sharePeerHeading: '来自 {device}',
        sharePeerEmpty: '对方还没有共享。',
        shareUnreachable: '仅限局域网/当前不可达',
        shareOpen: '打开',
        shareRemoteViewTitle: '远端对话',
        shareRemoteClose: '停止查看',
        shareRemoteNoMessages: '还没有消息。',
        shareRemotePlaceholder: '输入消息…',
        shareRemoteSend: '发送',
        shareRemoteReadOnly: '对方把这个共享设为只读，不能发送。',
        shareRemoteUnreachable: '当前不可达（可能不在同一局域网）。',
        shareRemoteSendFailed: '发送失败，输入已保留。',
        workerBarPending: '我是 {manager} 的员工 · 第 {round} 轮 · 等待本轮回报',
        workerBarLine: '我是 {manager} 的员工 · 第 {round} 轮 · 上次回报 {ago}',
        workerBarNoReport: '我是 {manager} 的员工 · 第 {round} 轮 · 还没有回报',
        workerBarCopyId: '复制会话 id',
        workerAgoSeconds: '{count} 秒前',
        workerAgoMinutes: '{count} 分钟前',
        workerAgoHours: '{count} 小时前',
        relayRiskHub: '中继只把消息留在内存 15 分钟；对方离线超过 15 分钟可能收不到，需重新派发。',
        relayRiskNtfy: '公共免费中继，非端到端加密；长报告会消耗配额，可能丢失。',
        relayHubUrl: 'Hub 地址',
        relayLocalhostHint: 'hub 缺省只监听 127.0.0.1，只有本机能连；跨设备要在启动 hub 时显式加 --host 0.0.0.0，并自行在外层加 HTTPS 隧道，这里填隧道或局域网地址。',
        relayRoom: '房间',
        relayToken: '令牌',
        relayTokenKeep: '留空保留已保存的令牌',
        relayDevice: '设备名',
        relayDeviceHint: '设备名由字母、数字、下划线或连字符组成，两台设备各用一个。',
        relayTokenHint: '令牌至少 8 位、由你自己生成，两台设备填同一个；它不会被回显，启动日志里只有 sha256 指纹。有已保存的令牌时留空即沿用。',
        relayTokenTooShort: '令牌至少 8 位，且不能写成 true；真正的拦截在 hub 启动时，这里只是提前提示。',
        relaySave: '保存中继设置',
        relayTest: '测试连接',
        relayTestHint: '连接测试使用已保存的设置。',
        relaySaved: '中继设置已保存。',
        relaySavedPending: '已保存，插件正在重新加载；稍后点「刷新」查看状态。',
        relayNotSaved: '中继设置未保存。',
        relayTestOk: '连接测试通过。',
        relayStatusTitle: '中继状态',
        relayConnected: '已连接',
        relayReconnecting: '断开 / 重连中',
        relayUnknown: '未知',
        relayNoError: '无',
        relayLastPollLine: '最近轮询：{time}',
        relayLastSuccessLine: '最近成功轮询：{time}',
        relayFailureLine: '连续失败 {count} 次',
        relayFailureUnknown: '连续失败次数未知',
        relayRateLimitLine: '限流：最近 30 分钟 {count} 次',
        relayRateLimitUnknown: '限流：最近 30 分钟次数未知',
        relayRateLimitUntil: '限流解除：{time}',
        relayRateLimited: '限流等待中',
        relayNever: '从未',
        lastErrorLine: '最近错误：{detail}',
        relayStatusLine: '设备 {device} · 房间 {room}',
        relayMissingHubUrl: '请填写 Hub 地址。',
        relayMissingToken: '请填写令牌：至少 8 位，两台设备要一致。',
        relayMissingRoom: '请填写房间名。',
        aliasTitle: '本机别名',
        aliasHint: '在员工设备上把当前对话注册为别名，经理在另一台设备用「关联远端员工」把它接进来。',
        aliasPlaceholder: '如 worker-a',
        aliasRegister: '把当前对话注册为员工',
        aliasDone: '别名已注册。',
        aliasRemoved: '别名已删除。',
        aliasRemove: '删除',
        aliasEmpty: '本机还没有别名。',
        aliasOff: '启用中继后才能注册别名。',
        remoteTitle: '关联远端员工',
        remoteDevice: '远端设备',
        remoteWorker: '远端别名',
        remoteName: '显示名',
        remoteLink: '关联远端员工',
        remoteMissing: '请填写远端设备和别名。',
        remoteLinkDone: '已关联远端员工，接着给它派发任务。',
        stageTitle: '阶段待办（To-do）',
        stageIntro: '先写好几个大阶段，完成一个会自动派发下一个。',
        stageEmpty: '还没有阶段。先添加几个大阶段，完成一个会自动派发下一个。',
        stageSummaryEmpty: '阶段：还没有阶段',
        stageSummaryLine: '阶段：共 {total} 个 · 待开始 {pending} · 进行中 {active} · 已完成 {done}',
        stageWorker: '员工',
        stageNoWorker: '还没有可用的员工，先关联一个。',
        stageAddTitle: '阶段标题',
        stagePrompt: '提示词',
        stageAcceptance: '验收标准',
        stageAdd: '添加到阶段队列',
        queueTitle: '对话待办（自动连发）',
        queueIntro: '给这个对话预先写好一系列提示词；每轮结束后自动发下一条。',
        queueAddTitle: '标题（可选）',
        queuePrompt: '提示词 / 任务',
        queueAdd: '加到队尾',
        queueStart: '发送下一条',
        queuePause: '暂停自动连发',
        queueResume: '恢复自动连发',
        queueClear: '清空待发',
        queueEmpty: '还没有待办。',
        queuePending: '待发',
        queueSent: '进行中',
        queueDone: '完成',
        queueRemove: '删除',
        queueUntitled: '未命名任务',
        queueAuto: '自动连发',
        queuePaused: '已暂停',
        queueFailed: '失败',
        queueReset: '重置队列',
        queueLoadFailedLine: '读取队列失败：{detail}',
        queueRefreshSkipped: '队列块已跳过：有队列操作正在进行，避免覆盖你刚点的结果；稍后再点「刷新」即可。',
        stageAdded: '阶段已添加。',
        stageStarted: '阶段已开始。',
        stageFinished: '阶段已完成。',
        stageRemoved: '阶段已删除。',
        stageUntitled: '未命名阶段',
        stagePromptEmpty: '（无提示词）',
        stageStatusPending: '待开始',
        stageStatusActive: '进行中',
        stageStatusDone: '已完成',
        stageStart: '开始',
        stageRemove: '删除',
        stageClear: '清空阶段',
        stageCleared: '阶段已清空。',
        confirmClearStages: '清空阶段队列里待开始和已完成的阶段？进行中的阶段会保留。',
        stageBlockedPending: '这个员工本轮任务还没有回报，先验收这一轮，再开始或推进阶段。',
        stageBlockedActive: '已有进行中的阶段：先「完成并发下一阶段」，才能开始新的阶段。',
        stageBlockedPrevious: '请先开始或完成前一个阶段，再开始这一个。',
        stagePass: '通过验收',
        stageReject: '打回',
        stageRejectNoteLabel: '打回原因（可选）',
        stageRejectSubmit: '确认打回',
        stageRejectCancel: '取消',
        stageVerdictPassed: '通过',
        stageVerdictRejected: '打回',
        stageVerdictNoteLine: '打回原因：{note}',
        stageCompletedAt: '完成于 {ago}',
        stageRetry: '重试本阶段',
        stageRetryHint: '重试会把该阶段重新排队为「待开始」。',
        stageStatusFailed: '失败',
        stageSummaryFailed: ' · 失败 {failed}',
        stageRetried: '已重新排队。',
        menuSetManager: '设为项目经理并启动',
        menuWorkerName: '新员工名字',
        menuWorkerDefault: '员工',
        menuFailed: '创建员工失败',
      },
      en: {
        nav: 'Collab To-do',
        title: 'Collab To-do',
        intro: 'Organise conversations into a collaboration network: a manager creates workers, dispatches tasks and reviews reports; pre-write a prompt queue for any conversation to advance after each turn. Collaboration is the core; the to-do queue strings long workflows together.',
        guideTitle: 'Three steps',
        guideStep1: 'Pick the conversation to work on (the open one is selected by default).',
        guideStep2: 'To collaborate: link a worker in **Current conversation**, or right-click a conversation and choose **Set as project manager (start)** so the manager creates workers, dispatches and reviews.',
        guideStep3: 'To string tasks: add prompts to **Conversation to-do** below and click **Send next**; the next one is sent when a turn ends.',
        guideMore: 'Show details',
        guideLess: 'Hide details',
        guideDetail: [
          '① Link a worker',
          '• In Current conversation, pick a worker conversation and click Link; with one worker you can omit worker.',
          '• To create one: type a name and click New worker.',
          '• Right-click a sidebar conversation → Set as project manager (start): creates a starter worker and lets that conversation create more itself.',
          '',
          '② How the manager works',
          '• State the goal in the manager conversation; it uses collab_worker_create and collab_dispatch.',
          '• A finished worker turn comes back as a [Collaboration report]; review it, dispatch again, or call collab_done.',
          '• With several workers, reports are merged into one digest within a window (30s default); a single worker still reports immediately, so the manager context is not flooded.',
          '• The manager should not do the workers’ execution; keep its context for review and dispatching.',
          '',
          '③ Conversation to-do',
          '• For any ordinary conversation: add several prompts, then click Send next.',
          '• The next prompt is sent when the current turn ends; pause, resume or clear pending items.',
          '• Failed/aborted items turn red and pause auto-advance; Reset queue returns stuck items to pending.',
          '',
          '④ Stage queue (manager)',
          '• Pre-write stages for one worker; Start, then Complete to dispatch the next stage.',
          '• Stages go to workers; the conversation to-do goes to this conversation itself.',
          '',
          '⑤ Cross-device',
          '• Self-hosted hub: on the hub machine run node hub.js --port 8787 --token <your-secret>; the secret is yours, at least 8 characters, the same on both devices. A missing, empty, "true" or shorter token makes the hub print usage and exit non-zero.',
          '• The hub binds 127.0.0.1 by default (this machine only); for another device start it with an explicit --host 0.0.0.0 and put an HTTPS tunnel in front.',
          '• Startup prints only the token\'s sha256 fingerprint (first 8 chars), never the token itself — there is nothing to copy out of the log.',
          '• After a hub restart the client re-aligns by instance on its own; no cache clearing or cursor editing is needed.',
          '• Free ntfy: same room + long token on both devices; no deployment, public server.',
          '• Worker device registers an alias; manager links device + alias; press Test connection.',
          '• Remote workers do not share files: use a common git remote/network drive, or return patches.',
          '',
          '⑥ Language and prefixes',
          '• Switch message language at the top; zh prefixes 【项目经理】/【员工】, en [Manager]/[Worker].',
        ].join('\n'),
        summaryExpand: 'Expand',
        summaryCollapse: 'Collapse',
        workSession: 'Working conversation',
        workSessionHint: 'The conversation to act on. When you create a link, it becomes the project manager.',
        messageLanguage: 'Message language',
        langZh: '中文',
        langEn: 'English',
        languageChanged: 'Message language changed; reloading…',
        languageNotSaved: 'Language not saved: edit language in cordis.patch.yml by hand.',
        noSessions: 'No conversation is available yet. Create one in the sidebar first.',
        loading: 'Loading…',
        refresh: 'Refresh',
        busy: 'Working…',
        boardTitle: 'All tasks',
        boardSummary: '{active} active / {total} total',
        boardReadAt: 'Read at {time}',
        boardReadAtStale: 'Read at {time} · may be stale',
        boardGroupManagerLine: 'Project manager: {manager}',
        noTasks: 'No collaboration task yet.',
        currentTitle: 'Current conversation',
        linkTitle: 'Link a worker',
        peer: 'Worker conversation',
        peerNew: 'Create a new worker conversation',
        link: 'Link',
        linkMode: 'Link mode',
        modeTemporary: 'Temporary (unbind when done)',
        modePermanent: 'Permanent (until unlinked)',
        modeTempShort: 'Temporary',
        modePermShort: 'Permanent',
        projectLine: 'Project: {project}',
        remoteLabel: 'remote',
        starLabel: 'Star it on GitHub ★',
        projectUnnamed: 'Unnamed project',
        projectSave: 'Save project name',
        projectSaved: 'Project name updated',
        linkDone: 'Worker linked. Dispatch tasks from the manager conversation.',
        workerPrefixHint: 'Linking adds a 【项目经理】/【员工】 prefix to both titles; unlinking removes it.',
        managerTitle: 'Project manager',
        workerTitle: 'Worker',
        workerHint: 'This conversation is a worker; the project goal and acceptance stay with the project manager.',
        leave: 'Leave',
        confirmLeave: 'Leave this collaboration?',
        round: 'Round',
        roundUnit: '',
        waited: 'waiting {time}',
        runningNow: 'Working',
        waiting: 'Waiting for report',
        idle: 'Idle',
        finished: 'Finished',
        noWorkers: 'No worker linked yet.',
        reportLine: 'Latest report: {status}',
        reportLineSummary: 'Latest report: {status} · {summary}',
        reminder: 'reminder {count}/{max}',
        unlink: 'Unlink',
        confirmUnlink: 'Remove the link to this worker?',
        removeDone: 'Link removed.',
        statusDone: 'Done',
        statusPartial: 'Partially done',
        statusBlocked: 'Blocked',
        statusUnreported: 'No explicit report',
        deliveryPending: 'Delivering (attempt {attempts})',
        deliveryFailed: 'Delivery failed: {detail}',
        deliveryNoDetail: 'Delivery failed (no error detail)',
        seconds: '{count}s',
        minutes: '{count}m',
        hours: '{count}h',
        relayTitle: 'Cross-device relay',
        relayIntro: 'Move a worker conversation to another machine. ntfy.sh is free and needs no deployment, but messages pass through a public server and the token only derives a private topic; a self-hosted hub is more private. Both devices use the same token, at least 8 characters; after a hub restart the client re-aligns by instance with no manual step.',
        relayModeLabel: 'Relay mode',
        relayOff: 'Off',
        relayHub: 'Self-hosted hub',
        relayNtfy: 'Free public relay ntfy.sh',
        relayOffHint: 'Turning it off stops polling and keeps the token for next time.',
        relayOffNoData: 'Relay is off; no poll data',
        pairTitle: 'Cross-device pairing',
        pairSummaryIdle: 'Not paired',
        pairSummaryWaiting: 'Not paired · code ready',
        pairSummaryPaired: 'Paired: {device} · {transport}',
        pairConnected: 'Paired',
        pairTransportLan: 'LAN direct',
        pairTransportNtfy: 'Public relay',
        pairTransportOff: 'Not connected',
        pairGenerate: 'Generate pairing code',
        pairGenerating: 'Generating…',
        pairCodeLabel: 'Pairing code',
        pairCodeHint: 'Enter this code on the same LAN to connect; turn on the public relay for other networks.',
        pairAddressLine: 'This device {address} · port {port}',
        pairCopyCode: 'Copy',
        pairCopied: 'Copied',
        pairCopyFailed: 'Copy failed; select the text and copy it manually.',
        pairJoinLabel: 'Enter pairing code',
        pairJoinPlaceholder: 'XXXX-XXXX-XXXX',
        pairJoin: 'Connect',
        pairJoining: 'Looking for the other device…',
        pairJoinTooShort: 'A pairing code is 12 characters (XXXX-XXXX-XXXX).',
        pairJoinDone: 'Paired; the peer workers are now all visible.',
        pairRegenerate: 'Regenerate (the old code stops working)',
        pairConfirmRotate: 'Regenerating invalidates the old code immediately. Continue?',
        pairRotated: 'New pairing code generated; the old one no longer works.',
        pairRefresh: 'Refresh status',
        pairWaitingHint: 'Waiting for the other device to enter this code…',
        pairUnpair: 'Unpair',
        pairConfirmUnpair: 'Unpair from this device?',
        pairUnpaired: 'Unpaired.',
        pairPeerDevice: 'Peer device {device}',
        pairPeerAddress: 'Address {address}:{port}',
        pairWorkersTitle: 'Remote workers',
        pairWorkersEmpty: 'The peer has not registered any worker alias yet. On the peer device, open the settings page and register a conversation as a worker under Local aliases.',
        pairWorkerOnline: 'online',
        pairWorkerOffline: 'offline',
        pairWorkerUnknown: 'unknown',
        pairWorkerLinked: 'Linked',
        pairWorkerLink: 'Link',
        pairWorkerUnlink: 'Unlink',
        pairNtfyToggle: 'Use the public relay (ntfy) across networks',
        pairNtfyHint: 'The public relay is not encrypted and long reports may be dropped; fallback only.',
        pairNtfyUnavailable: 'This build does not support the public relay.',
        pairFailBadCode: 'That pairing code is invalid; check it and try again.',
        pairFailNotFound: 'Device not found: it may be on another network, or the peer regenerated its code.',
        pairFailTimeout: 'Timed out: check both devices are on the same LAN, or turn on the public relay.',
        pairFailHttp: 'Connection failed (transport error); try again shortly.',
        pairFailUnknown: 'Pairing failed: {detail}',
        pairUnavailable: 'Pairing is unavailable in this host build (no /collab pair); use Advanced settings below to configure the relay manually.',
        advancedOpen: 'Advanced (manual hub / ntfy)',
        advancedHide: 'Hide advanced settings',
        simpleIntro: 'Link workers, dispatch tasks, review reports.',
        simpleRoleManager: 'I am the manager',
        simpleRoleWorker: 'I am a worker',
        simpleRoleNone: 'Not in a collaboration',
        simpleStatusLine: '{role} · current conversation: {title}',
        simpleRelayRateLimited: ' · relay rate limited',
        simpleActionLink: 'Link a worker',
        simpleActionDispatch: 'Dispatch a task',
        simpleActionReview: 'Review the report',
        simpleActionView: 'View this round',
        simplePairEntry: 'Pair',
        simplePairConnected: 'Connected {device}',
        simpleMore: 'More settings',
        simpleBack: 'Back to simple view',
        shareTitle: 'Shared conversation',
        shareNew: 'New share',
        shareModeLabel: 'Mode',
        shareModeRead: 'Read-only',
        shareModeSend: 'Can send',
        shareTtlLabel: 'Valid for',
        shareTtl1h: '1 hour',
        shareTtl24h: '24 hours',
        shareTtl7d: '7 days',
        shareEmpty: 'No share yet; create one and send the link to another device.',
        shareCopy: 'Copy',
        shareStop: 'Stop',
        shareViewers: '{count} viewers',
        shareExpires: 'Until {time}',
        shareCopied: 'Link copied',
        shareStarted: 'Share created; link copied.',
        shareStopped: 'Share stopped.',
        shareUnavailable: 'Sharing is unavailable in this host build (no /collab share).',
        shareNoUrl: 'Created, but the host returned no link.',
        shareMineTitle: 'Shared by me',
        shareRemoteTitle: 'Shared with me ({device})',
        sharePeerHeading: 'From {device}',
        sharePeerEmpty: 'The other device has not shared anything yet.',
        shareUnreachable: 'LAN only / unreachable right now',
        shareOpen: 'Open',
        shareRemoteViewTitle: 'Remote conversation',
        shareRemoteClose: 'Stop viewing',
        shareRemoteNoMessages: 'No messages yet.',
        shareRemotePlaceholder: 'Type a message…',
        shareRemoteSend: 'Send',
        shareRemoteReadOnly: 'This share is read-only; sending is disabled.',
        shareRemoteUnreachable: 'Unreachable right now (maybe not on this LAN).',
        shareRemoteSendFailed: 'Send failed; your text is kept.',
        workerBarPending: 'Worker under {manager} · round {round} · waiting for this round',
        workerBarLine: 'Worker under {manager} · round {round} · last report {ago}',
        workerBarNoReport: 'Worker under {manager} · round {round} · no report yet',
        workerBarCopyId: 'Copy session id',
        workerAgoSeconds: '{count}s ago',
        workerAgoMinutes: '{count}m ago',
        workerAgoHours: '{count}h ago',
        relayRiskHub: 'The relay keeps messages in memory for 15 minutes only; a peer offline for longer may miss them and the round has to be dispatched again.',
        relayRiskNtfy: 'Public free relay, not end-to-end encrypted; long reports use quota and may be lost.',
        relayHubUrl: 'Hub URL',
        relayLocalhostHint: 'The hub binds 127.0.0.1 by default, so only this machine can connect; for another device start it with --host 0.0.0.0 and put an HTTPS tunnel in front, then enter that tunnel or LAN address here.',
        relayRoom: 'Room',
        relayToken: 'Token',
        relayTokenKeep: 'Leave blank to keep the saved token',
        relayDevice: 'Device name',
        relayDeviceHint: 'A device name uses letters, digits, underscore or hyphen; one per machine.',
        relayTokenHint: 'The token is yours, at least 8 characters, the same on both devices. It is never echoed back and the startup log shows only its sha256 fingerprint. Leave it blank to reuse a saved one.',
        relayTokenTooShort: 'The token needs at least 8 characters and cannot be "true"; the hub is the real gate at startup, this is only an early warning.',
        relaySave: 'Save relay settings',
        relayTest: 'Test connection',
        relayTestHint: 'The test uses the saved settings.',
        relaySaved: 'Relay settings saved.',
        relaySavedPending: 'Saved; the plugin is reloading. Refresh in a moment to see the state.',
        relayNotSaved: 'Relay settings were not saved.',
        relayTestOk: 'Connection test passed.',
        relayStatusTitle: 'Relay status',
        relayConnected: 'Connected',
        relayReconnecting: 'Disconnected / reconnecting',
        relayUnknown: 'Unknown',
        relayNoError: 'none',
        relayLastPollLine: 'Last poll: {time}',
        relayLastSuccessLine: 'Last successful poll: {time}',
        relayFailureLine: '{count} consecutive failures',
        relayFailureUnknown: 'Consecutive failures: unknown',
        relayRateLimitLine: 'Rate limit: {count} hits in the last 30 minutes',
        relayRateLimitUnknown: 'Rate limit: hit count unknown',
        relayRateLimitUntil: 'Rate limit lifts: {time}',
        relayRateLimited: 'Rate limited',
        relayNever: 'never',
        lastErrorLine: 'Last error: {detail}',
        relayStatusLine: 'Device {device} · room {room}',
        relayMissingHubUrl: 'Enter the hub URL.',
        relayMissingToken: 'Enter the token: at least 8 characters, identical on both devices.',
        relayMissingRoom: 'Enter a room name.',
        aliasTitle: 'Local aliases',
        aliasHint: 'Register this conversation as an alias on the worker device; the manager links it from the other machine.',
        aliasPlaceholder: 'e.g. worker-a',
        aliasRegister: 'Register this conversation as a worker',
        aliasDone: 'Alias registered.',
        aliasRemoved: 'Alias removed.',
        aliasRemove: 'Remove',
        aliasEmpty: 'No alias on this device yet.',
        aliasOff: 'Enable the relay before registering an alias.',
        remoteTitle: 'Link a remote worker',
        remoteDevice: 'Remote device',
        remoteWorker: 'Remote alias',
        remoteName: 'Display name',
        remoteLink: 'Link remote worker',
        remoteMissing: 'Enter the remote device and alias.',
        remoteLinkDone: 'Remote worker linked; dispatch a task next.',
        stageTitle: 'To-do list',
        stageIntro: 'Write a few large stages up front; completing one dispatches the next automatically.',
        stageEmpty: 'No stage yet. Add a few large stages; completing one dispatches the next automatically.',
        stageSummaryEmpty: 'Stages: none yet',
        stageSummaryLine: 'Stages: {total} total · {pending} pending · {active} active · {done} done',
        stageWorker: 'Worker',
        stageNoWorker: 'No worker available; link one first.',
        stageAddTitle: 'Stage title',
        stagePrompt: 'Prompt',
        stageAcceptance: 'Acceptance',
        stageAdd: 'Add to stage queue',
        queueTitle: 'Conversation to-do (auto-advance)',
        queueIntro: 'Pre-write a series of prompts for this conversation; the next one is sent when a turn ends.',
        queueAddTitle: 'Title (optional)',
        queuePrompt: 'Prompt / task',
        queueAdd: 'Append',
        queueStart: 'Send next',
        queuePause: 'Pause auto-advance',
        queueResume: 'Resume auto-advance',
        queueClear: 'Clear pending',
        queueEmpty: 'No items yet.',
        queuePending: 'Pending',
        queueSent: 'Running',
        queueDone: 'Done',
        queueRemove: 'Remove',
        queueUntitled: 'Untitled task',
        queueAuto: 'Auto-advance',
        queuePaused: 'Paused',
        queueFailed: 'Failed',
        queueReset: 'Reset queue',
        queueLoadFailedLine: 'Failed to load the queue: {detail}',
        queueRefreshSkipped: 'Queue block skipped: a queue action is running, so its result was not overwritten. Refresh again shortly.',
        stageAdded: 'Stage added.',
        stageStarted: 'Stage started.',
        stageFinished: 'Stage finished.',
        stageRemoved: 'Stage removed.',
        stageUntitled: 'Untitled stage',
        stagePromptEmpty: '(no prompt)',
        stageStatusPending: 'Pending',
        stageStatusActive: 'Active',
        stageStatusDone: 'Done',
        stageStart: 'Start',
        stageRemove: 'Remove',
        stageClear: 'Clear stages',
        stageCleared: 'Stages cleared.',
        confirmClearStages: 'Clear pending and finished stages? The active stage is kept.',
        stageBlockedPending: 'This worker has an unreported round; review it before starting or advancing a stage.',
        stageBlockedActive: 'A stage is already active; complete it before starting another.',
        stageBlockedPrevious: 'Start or finish the previous stage first.',
        stagePass: 'Pass review',
        stageReject: 'Send back',
        stageRejectNoteLabel: 'Reason (optional)',
        stageRejectSubmit: 'Confirm send-back',
        stageRejectCancel: 'Cancel',
        stageVerdictPassed: 'Passed',
        stageVerdictRejected: 'Sent back',
        stageVerdictNoteLine: 'Reason: {note}',
        stageCompletedAt: 'Completed {ago}',
        stageRetry: 'Retry this stage',
        stageRetryHint: 'Retrying puts this stage back in the pending queue.',
        stageStatusFailed: 'Failed',
        stageSummaryFailed: ' · {failed} failed',
        stageRetried: 'Queued again.',
        menuSetManager: 'Set as project manager (start)',
        menuWorkerName: 'New worker name',
        menuWorkerDefault: 'Worker',
        menuFailed: 'Could not create the worker',
      },
    }

    const S = {
      page: { maxWidth: 820, display: 'flex', flexDirection: 'column', gap: 18, color: 'var(--dsw-alias-label-primary)', fontSize: 13, lineHeight: 1.55 },
      title: { margin: 0, fontSize: 18, fontWeight: 600 },
      introText: { margin: 0, color: 'var(--dsw-alias-label-secondary)' },
      emptyHint: { margin: 0, color: 'var(--dsw-alias-label-secondary)' },
      hint: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12, margin: 0 },
      card: { display: 'flex', flexDirection: 'column', gap: 12, padding: 16, border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 12, background: 'var(--dsw-alias-bg-layer-1)' },
      cardHead: { display: 'flex', gap: 8, alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap' },
      cardTitle: { margin: 0, fontSize: 14, fontWeight: 600 },
      sectionTitle: { margin: 0, fontSize: 14, fontWeight: 600 },
      row: { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
      label: { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' },
      input: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-base)', color: 'var(--dsw-alias-label-primary)', fontSize: 13, fontFamily: 'inherit' },
      primary: { padding: '8px 14px', borderRadius: 8, border: '1px solid transparent', background: 'var(--dsw-alias-brand-primary)', color: '#fff', fontSize: 13, cursor: 'pointer' },
      secondary: { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--dsw-alias-border-l2)', background: 'transparent', color: 'var(--dsw-alias-label-primary)', fontSize: 12, cursor: 'pointer' },
      starLink: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 999, border: '1px solid var(--dsw-alias-border-l2)', color: 'var(--dsw-alias-label-secondary)', fontSize: 12, textDecoration: 'none' },
      danger: { padding: '6px 12px', borderRadius: 8, border: '1px solid var(--dsw-alias-state-error-primary)', background: 'transparent', color: 'var(--dsw-alias-state-error-primary)', fontSize: 12, cursor: 'pointer' },
      badge: { display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: 'var(--dsw-alias-bg-layer-2)', whiteSpace: 'nowrap' },
      mono: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 11, color: 'var(--dsw-alias-label-secondary)', wordBreak: 'break-all' },
      chatRowUser: { display: 'flex', justifyContent: 'flex-end' },
      chatRowPeer: { display: 'flex', justifyContent: 'flex-start' },
      chatUser: { maxWidth: '78%', padding: '6px 10px', borderRadius: 10, whiteSpace: 'pre-wrap', background: 'var(--dsw-alias-brand-primary)', color: '#fff' },
      chatPeer: { maxWidth: '78%', padding: '6px 10px', borderRadius: 10, whiteSpace: 'pre-wrap', background: 'var(--dsw-alias-bg-layer-2)' },
      chatTool: { maxWidth: '78%', padding: '2px 10px', borderRadius: 4, fontSize: 12, opacity: 0.75, whiteSpace: 'pre-wrap', borderLeft: '3px solid var(--dsw-alias-border-l2)' },
      pairCode: { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 22, fontWeight: 600, letterSpacing: 2, padding: '6px 10px', borderRadius: 8, background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l1)' },
      muted: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 },
      notice: { fontSize: 12, whiteSpace: 'pre-wrap', margin: 0 },
      worker: { display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 10, background: 'var(--dsw-alias-bg-base)' },
      workerMain: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 },
      workerName: { fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      taskRow: { display: 'flex', gap: 12, alignItems: 'flex-start', justifyContent: 'space-between', padding: '10px 12px', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 10, background: 'var(--dsw-alias-bg-base)' },
      taskMain: { display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: 1 },
      taskTitle: { fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      taskText: { margin: 0, color: 'var(--dsw-alias-label-secondary)', fontSize: 12, maxHeight: 34, overflow: 'hidden', wordBreak: 'break-word' },
    }

    /** Read every renderable conversation from the client session store. */
    function sessionRows(snapshot) {
      const byId = snapshot && typeof snapshot === 'object' && snapshot.byId !== null && typeof snapshot.byId === 'object' ? snapshot.byId : {}
      const rows = []
      for (const key of Object.keys(byId)) {
        const item = byId[key]
        if (item === null || typeof item !== 'object') continue
        const id = typeof item.id === 'string' ? item.id : key
        if (typeof id !== 'string' || id === '') continue
        if (item.origin === 'subagent') continue
        const retained = item.retainedBy !== undefined && (item.retainedBy.mainView ?? 0) > 0
        rows.push({
          id,
          title: typeof item.title === 'string' && item.title !== '' ? item.title : id,
          updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : (typeof item.createdAt === 'number' ? item.createdAt : 0),
          retained,
          running: item.running === true,
        })
      }
      rows.sort((left, right) => (Number(right.retained) - Number(left.retained)) || (right.updatedAt - left.updatedAt))
      return rows
    }

    /** Run one `/collab` line on a session and return its JSON payload. */
    async function runCommand(commands, sessionId, line) {
      if (commands === undefined || commands === null || typeof commands.execute !== 'function') throw new Error('command channel unavailable')
      const response = await commands.execute(sessionId, line, [])
      if (response === undefined || response === null || response.ok !== true) {
        const failure = response && response.error
        throw new Error(failure === undefined ? 'command failed' : `${failure.code}: ${failure.message}`)
      }
      const execution = response.value
      if (execution === undefined) throw new Error(`unknown command: ${line}`)
      const result = execution.result
      if (result === undefined || result === null) throw new Error('command returned no result')
      if (result.kind === 'error') throw new Error(result.text)
      const text = result.text ?? ''
      if (text === '') return null
      try {
        return JSON.parse(text)
      } catch {
        return { message: text }
      }
    }

    function CollabSettings(props) {
      const t = typeof props.t === 'function' ? props.t : (key) => key
      const commands = props.commands
      const useSessions = typeof props.useSessions === 'function' ? props.useSessions : (selector) => selector(undefined)
      const snapshot = useSessions((state) => state)
      const sessions = React.useMemo(() => sessionRows(snapshot), [snapshot])
      const [workId, setWorkId] = React.useState(props.initialWorkId)
      const [board, setBoard] = React.useState(props.initialBoard === undefined ? null : props.initialBoard)
      const [error, setError] = React.useState(null)
      const [notice, setNotice] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [peer, setPeer] = React.useState('new')
      const [mode, setMode] = React.useState('temporary')
      const [projectDraft, setProjectDraft] = React.useState('')
      const [relayMode, setRelayMode] = React.useState('off')
      const [relayHubUrl, setRelayHubUrl] = React.useState('')
      const [relayRoom, setRelayRoom] = React.useState('')
      const [relayToken, setRelayToken] = React.useState('')
      const [relayDevice, setRelayDevice] = React.useState('')
      const [relayState, setRelayState] = React.useState(null)
      const [relayMessage, setRelayMessage] = React.useState(null)
      const [relayError, setRelayError] = React.useState(null)
      const [relayBusy, setRelayBusy] = React.useState(false)
      const [aliases, setAliases] = React.useState([])
      const [aliasDraft, setAliasDraft] = React.useState('')
      const [remoteDevice, setRemoteDevice] = React.useState('')
      const [remoteWorker, setRemoteWorker] = React.useState('')
      const [remoteName, setRemoteName] = React.useState('')
      const [stageWorker, setStageWorker] = React.useState('')
      const [stageTitle, setStageTitle] = React.useState('')
      const [stagePrompt, setStagePrompt] = React.useState('')
      const [stageAcceptance, setStageAcceptance] = React.useState('')
      const [queue, setQueue] = React.useState(null)
      const [queueTitle, setQueueTitle] = React.useState('')
      const [queuePrompt, setQueuePrompt] = React.useState('')
      const [queueBusy, setQueueBusy] = React.useState(false)
      const [showGuide, setShowGuide] = React.useState(false)
      const [showRelay, setShowRelay] = React.useState(false)
      const [showStage, setShowStage] = React.useState(false)
      const [showBoard, setShowBoard] = React.useState(false)
      const [queueError, setQueueError] = React.useState(null)
      const [queueSkipped, setQueueSkipped] = React.useState(false)
      const [boardReadAt, setBoardReadAt] = React.useState(null)
      const [boardStale, setBoardStale] = React.useState(false)
      const [showAdvanced, setShowAdvanced] = React.useState(false)
      const [pairState, setPairState] = React.useState('idle')
      const [pairCode, setPairCode] = React.useState('')
      const [pairMeta, setPairMeta] = React.useState(null)
      const [pairJoinDraft, setPairJoinDraft] = React.useState('')
      const [pairStatus, setPairStatus] = React.useState(null)
      const [pairBusy, setPairBusy] = React.useState(false)
      const [pairMessage, setPairMessage] = React.useState(null)
      const [pairError, setPairError] = React.useState(null)
      const [pairNtfy, setPairNtfy] = React.useState(false)
      const [workerStatus, setWorkerStatus] = React.useState(null)
      const [barCopy, setBarCopy] = React.useState('')
      const [rejectStageId, setRejectStageId] = React.useState('')
      const [rejectNote, setRejectNote] = React.useState('')
      const [simpleMode, setSimpleMode] = React.useState(true)
      const [simplePairStep, setSimplePairStep] = React.useState('none')
      const [shares, setShares] = React.useState(null)
      const [shareMode, setShareMode] = React.useState('read')
      const [shareTtl, setShareTtl] = React.useState('1h')
      const [shareBusy, setShareBusy] = React.useState(false)
      const [shareUrl, setShareUrl] = React.useState('')
      const [shareMessage, setShareMessage] = React.useState(null)
      const [shareError, setShareError] = React.useState(null)
      const [remotePeers, setRemotePeers] = React.useState(null)
      const [remoteOpenId, setRemoteOpenId] = React.useState('')
      const [remoteEvents, setRemoteEvents] = React.useState([])
      const [remoteMode, setRemoteMode] = React.useState('')
      const [remoteDraft, setRemoteDraft] = React.useState('')
      const [remoteBusy, setRemoteBusy] = React.useState(false)
      const [remoteError, setRemoteError] = React.useState(null)
      const remoteNextRef = React.useRef(0)
      const remoteSeenRef = React.useRef(null)
      const remoteRefreshRef = React.useRef(null)
      const commandsRef = React.useRef(commands)
      commandsRef.current = commands
      const workIdRef = React.useRef(workId)
      workIdRef.current = workId
      const queueReadSeq = React.useRef(0)
      const pairCodeRef = React.useRef('')

      React.useEffect(() => {
        if (workId !== undefined) return
        if (sessions.length === 0) return
        const preferred = sessions.find((row) => row.retained) ?? sessions[0]
        setWorkId(preferred.id)
      }, [sessions, workId])

      const loadBoard = React.useCallback(async (sessionId) => {
        const value = await runCommand(commandsRef.current, sessionId, '/collab tasks')
        // A slow answer for a conversation the person already left must not overwrite the newer board.
        if (workIdRef.current === sessionId) {
          setBoard(value)
          setBoardReadAt(Date.now())
          setBoardStale(false)
        }
        return value
      }, [])

      React.useEffect(() => {
        if (workId === undefined) return undefined
        let cancelled = false
        setBusy(true)
        setError(null)
        setNotice(null)
        setBoard(null)
        setBoardReadAt(null)
        setBoardStale(false)
        loadBoard(workId)
          .then((value) => {
            if (!cancelled) setBoard(value)
          })
          .catch((cause) => {
            if (cancelled) return
            setBoard(null)
            setError(cause instanceof Error ? cause.message : String(cause))
          })
          .finally(() => {
            if (!cancelled) setBusy(false)
          })
        return () => {
          cancelled = true
        }
      }, [workId, loadBoard])

      // One single-shot timer per snapshot flips the stale marker; it is not a poll and is cleared on unmount.
      React.useEffect(() => {
        if (boardReadAt === null) return undefined
        const remaining = BOARD_STALE_MS - (Date.now() - boardReadAt)
        if (remaining <= 0) {
          setBoardStale(true)
          return undefined
        }
        const handle = setTimeout(() => setBoardStale(true), remaining)
        return () => clearTimeout(handle)
      }, [boardReadAt])

      // Re-read the board once when the page becomes visible again or the window regains focus.
      React.useEffect(() => {
        if (workId === undefined) return undefined
        if (typeof document === 'undefined' || typeof window === 'undefined') return undefined
        const reload = () => {
          if (document.visibilityState === 'hidden') return
          void loadBoard(workId).catch(() => undefined)
        }
        const onVisibility = () => {
          if (document.visibilityState === 'visible') reload()
        }
        document.addEventListener('visibilitychange', onVisibility)
        window.addEventListener('focus', reload)
        return () => {
          document.removeEventListener('visibilitychange', onVisibility)
          window.removeEventListener('focus', reload)
        }
      }, [workId, loadBoard])

      React.useEffect(() => {
        if (workId === undefined) return undefined
        let cancelled = false
        const load = async () => {
          try {
            const value = await runCommand(commandsRef.current, workId, '/collab relay {"action":"get"}')
            if (cancelled) return
            applyRelayState(value)
            if (value === null || typeof value !== 'object' || value.mode === 'off') {
              setAliases([])
              return
            }
            const list = await runCommand(commandsRef.current, workId, '/collab remote {"action":"aliases"}')
            if (!cancelled && list !== null && typeof list === 'object' && Array.isArray(list.aliases)) setAliases(list.aliases)
          } catch {
            // The relay state is optional for this page; keep whatever the person is typing.
          }
        }
        void load()
        return () => {
          cancelled = true
        }
      }, [workId])

      const act = async (line, successText) => {
        if (workId === undefined) return
        setBusy(true)
        setError(null)
        setNotice(null)
        try {
          const value = await runCommand(commandsRef.current, workId, line)
          setNotice(value !== null && typeof value === 'object' && typeof value.message === 'string' ? value.message : successText)
          await loadBoard(workId)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setBusy(false)
        }
      }

      const refresh = async () => {
        if (workId === undefined) return
        setBusy(true)
        setError(null)
        try {
          await loadBoard(workId)
          // Read the queue block too, but never clobber a queue action that is still in flight:
          // a quiet read drops its own result (and says so) when a newer operation has taken over.
          await readQueue(workId, undefined, { quiet: true })
          const relay = await readRelay(workId).catch(() => null)
          if (relay !== null && relay.mode !== 'off') await loadAliases(workId).catch(() => undefined)
          await readPairStatus(workId).catch(() => undefined)
          await readShares(workId).catch(() => undefined)
          await readRemoteShares(workId).catch(() => undefined)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setBusy(false)
        }
      }

      React.useEffect(() => {
        if (workId === undefined) return undefined
        let cancelled = false
        const load = async () => {
          try {
            const value = await runCommand(commandsRef.current, workId, '/collab pair {"action":"status"}')
            if (cancelled || workIdRef.current !== workId) return
            applyPairStatus(value)
          } catch {
            if (cancelled || workIdRef.current !== workId) return
            setPairStatus(null)
            setPairState('unavailable')
          }
        }
        void load()
        return () => {
          cancelled = true
        }
      }, [workId])

      const changeLanguage = async (code) => {
        if (workId === undefined) return
        setBusy(true)
        setError(null)
        setNotice(t('languageChanged'))
        try {
          await runCommand(commandsRef.current, workId, `/collab language ${JSON.stringify({ language: code })}`)
        } catch {
          // A config write restarts the Host plugin; the pending call may reject.
        }
        await new Promise((resolve) => setTimeout(resolve, 1200))
        try {
          const next = await loadBoard(workId)
          if (next === null || next === undefined || next.language !== code) {
            setError(t('languageNotSaved'))
          }
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setBusy(false)
        }
      }

      const linkWorker = () => {
        void act(`/collab link ${JSON.stringify({ peer, mode })}`, t('linkDone'))
      }

      const removeWorker = (worker) => {
        if (typeof window.confirm === 'function' && !window.confirm(t('confirmUnlink'))) return
        void act(`/collab unlink ${JSON.stringify({ worker })}`, t('removeDone'))
      }

      const leaveCollaboration = () => {
        if (typeof window.confirm === 'function' && !window.confirm(t('confirmLeave'))) return
        void act(`/collab unlink ${JSON.stringify({})}`, t('removeDone'))
      }

      const saveProject = () => {
        const name = projectDraft.trim()
        if (name === '') return
        void act(`/collab project ${JSON.stringify({ name })}`, t('projectSaved')).then(() => setProjectDraft(''))
      }

      const applyRelayState = (value) => {
        if (value === null || typeof value !== 'object') return
        setRelayState(value)
        setRelayMode(value.mode === 'hub' || value.mode === 'ntfy' ? value.mode : 'off')
        setRelayHubUrl(typeof value.hubUrl === 'string' ? value.hubUrl : '')
        setRelayRoom(typeof value.room === 'string' ? value.room : '')
        setRelayDevice(typeof value.device === 'string' ? value.device : '')
      }

      const readRelay = async (sessionId) => {
        const value = await runCommand(commandsRef.current, sessionId, '/collab relay {"action":"get"}')
        applyRelayState(value)
        return value
      }

      const loadAliases = async (sessionId) => {
        const value = await runCommand(commandsRef.current, sessionId, '/collab remote {"action":"aliases"}')
        setAliases(value !== null && typeof value === 'object' && Array.isArray(value.aliases) ? value.aliases : [])
        return value
      }

      /**
       * Read one session's queue; stale session responses are discarded.
       * A quiet read does not claim the sequence, so it can never overwrite a queue action that is
       * still in flight: when that happens it reports the skip instead of applying older data.
       */
      const readQueue = async (sessionId, isCancelled, options) => {
        const quiet = options !== undefined && options !== null && options.quiet === true
        const seq = quiet ? queueReadSeq.current : ++queueReadSeq.current
        const cancelled = () => typeof isCancelled === 'function' && isCancelled()
        const stale = () => cancelled() || workIdRef.current !== sessionId || seq !== queueReadSeq.current
        try {
          const value = await runCommand(commandsRef.current, sessionId, '/collab queue {"action":"list"}')
          if (value !== null && typeof value === 'object' && Array.isArray(value.items) && value.sessionId === sessionId) {
            if (!stale()) {
              setQueue(value)
              setQueueError(null)
              setQueueSkipped(false)
            } else if (quiet && !cancelled() && workIdRef.current === sessionId) {
              setQueueSkipped(true)
            }
          }
          return value
        } catch (cause) {
          if (!stale()) {
            setQueue(null)
            setQueueError(cause instanceof Error ? cause.message : String(cause))
          }
          return null
        }
      }

      const queueAction = async (action, extra = {}) => {
        if (workId === undefined) return
        const sessionId = workId
        const seq = ++queueReadSeq.current
        setQueueBusy(true)
        setError(null)
        setNotice(null)
        setQueueError(null)
        try {
          const value = await runCommand(commandsRef.current, sessionId, `/collab queue ${JSON.stringify({ action, ...extra })}`)
          const current = workIdRef.current === sessionId && seq === queueReadSeq.current
          if (current && value !== null && typeof value === 'object' && Array.isArray(value.items) && value.sessionId === sessionId) {
            setQueue(value)
            setQueueError(null)
            setQueueSkipped(false)
          }
          if (action === 'add' && current) {
            setQueueTitle('')
            setQueuePrompt('')
          }
        } catch (cause) {
          if (workIdRef.current === sessionId && seq === queueReadSeq.current) {
            setError(cause instanceof Error ? cause.message : String(cause))
          }
        } finally {
          setQueueBusy(false)
        }
      }

      React.useEffect(() => {
        if (workId === undefined) {
          setQueue(null)
          setQueueError(null)
          setQueueSkipped(false)
          return undefined
        }
        let cancelled = false
        setQueue(null)
        setQueueError(null)
        setQueueSkipped(false)
        void readQueue(workId, () => cancelled)
        return () => {
          cancelled = true
        }
      }, [workId])

      const runAction = async (line, successText) => {
        if (workId === undefined) return
        setBusy(true)
        setError(null)
        setNotice(null)
        try {
          await runCommand(commandsRef.current, workId, line)
          setNotice(successText)
          await loadBoard(workId)
        } catch (cause) {
          setError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setBusy(false)
        }
      }

      const saveRelay = async () => {
        if (workId === undefined) return
        const mode = relayMode
        const token = relayToken.trim()
        // The Host keeps the stored token when hubToken is empty and keepToken is set.
        const keepToken = token === '' && relayState !== null && relayState.hasToken === true
        if (mode === 'hub' && relayHubUrl.trim() === '') {
          setRelayError(t('relayMissingHubUrl'))
          return
        }
        // Same floor the hub enforces at startup: at least 8 characters, never the literal "true".
        if (mode !== 'off' && token !== '' && (token.length < 8 || token === 'true')) {
          setRelayError(t('relayTokenTooShort'))
          return
        }
        if (mode !== 'off' && token === '' && !keepToken) {
          setRelayError(t('relayMissingToken'))
          return
        }
        if (mode === 'ntfy' && relayRoom.trim() === '') {
          setRelayError(t('relayMissingRoom'))
          return
        }
        setRelayBusy(true)
        setRelayError(null)
        setRelayMessage(null)
        const payload = {
          action: 'set',
          mode,
          hubUrl: relayHubUrl.trim(),
          hubRoom: relayRoom.trim(),
          hubToken: token,
          ...(keepToken ? { keepToken: true } : {}),
          deviceName: relayDevice.trim(),
        }
        let failure = null
        try {
          await runCommand(commandsRef.current, workId, `/collab relay ${JSON.stringify(payload)}`)
        } catch (cause) {
          // Saving a setting restarts the Host plugin, so this call may be interrupted.
          failure = cause instanceof Error ? cause.message : String(cause)
        }
        await new Promise((resolve) => setTimeout(resolve, 2000))
        try {
          const value = await readRelay(workId)
          if (value !== null && typeof value === 'object' && value.mode === mode) {
            setRelayMessage(t('relaySaved'))
            if (mode === 'off') setAliases([])
            else await loadAliases(workId).catch(() => undefined)
            await loadBoard(workId).catch(() => undefined)
          } else {
            setRelayError(failure === null ? t('relayNotSaved') : failure)
          }
        } catch {
          // The page may still be reconnecting after the reload.
          if (failure === null) setRelayMessage(t('relaySavedPending'))
          else setRelayError(failure)
        } finally {
          setRelayBusy(false)
        }
      }

      const testRelay = async () => {
        if (workId === undefined) return
        setRelayBusy(true)
        setRelayError(null)
        setRelayMessage(null)
        try {
          const value = await runCommand(commandsRef.current, workId, '/collab relay {"action":"test"}')
          const text = value !== null && typeof value === 'object' && typeof value.message === 'string' ? value.message : ''
          setRelayMessage(text === '' ? t('relayTestOk') : text)
          await readRelay(workId).catch(() => undefined)
        } catch (cause) {
          setRelayError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setRelayBusy(false)
        }
      }

      const registerAlias = async () => {
        if (workId === undefined) return
        const alias = aliasDraft.trim()
        if (alias === '') return
        setRelayBusy(true)
        setRelayError(null)
        setRelayMessage(null)
        try {
          await runCommand(commandsRef.current, workId, `/collab remote ${JSON.stringify({ action: 'alias', alias })}`)
          setRelayMessage(t('aliasDone'))
          setAliasDraft('')
          await loadAliases(workId).catch(() => undefined)
        } catch (cause) {
          setRelayError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setRelayBusy(false)
        }
      }

      const removeAlias = async (alias) => {
        if (workId === undefined) return
        setRelayBusy(true)
        setRelayError(null)
        setRelayMessage(null)
        try {
          await runCommand(commandsRef.current, workId, `/collab remote ${JSON.stringify({ action: 'remove-alias', alias })}`)
          setRelayMessage(t('aliasRemoved'))
          await loadAliases(workId).catch(() => undefined)
        } catch (cause) {
          setRelayError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setRelayBusy(false)
        }
      }

      const linkRemote = async () => {
        if (workId === undefined) return
        const device = remoteDevice.trim()
        const worker = remoteWorker.trim()
        if (device === '' || worker === '') {
          setRelayError(t('remoteMissing'))
          return
        }
        setRelayBusy(true)
        setRelayError(null)
        setRelayMessage(null)
        try {
          await runCommand(commandsRef.current, workId, `/collab remote ${JSON.stringify({ action: 'link', device, worker, name: remoteName.trim() })}`)
          setRelayMessage(t('remoteLinkDone'))
          setRemoteDevice('')
          setRemoteWorker('')
          setRemoteName('')
          await loadBoard(workId).catch(() => undefined)
        } catch (cause) {
          setRelayError(cause instanceof Error ? cause.message : String(cause))
        } finally {
          setRelayBusy(false)
        }
      }

      // ------------------------------------------------------------------ pairing
      const errorText = (cause) => (cause instanceof Error ? cause.message : String(cause))

      const copyText = async (text, doneKey) => {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(String(text))
            setPairError(null)
            setPairMessage(t(doneKey))
            return true
          }
        } catch {
          // fall through to the failure message below
        }
        setPairError(t('pairCopyFailed'))
        return false
      }

      /** Copy the current session id from the worker status bar, with its own inline feedback. */
      const copyWorkerId = async () => {
        if (workId === undefined) return
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(String(workId))
            setBarCopy('copied')
            return
          }
        } catch {
          // fall through to the failure note
        }
        setBarCopy('failed')
      }

      /** Map the host's failure reason onto a sentence the person can act on. */
      const pairFailText = (value) => {
        const reason = value !== null && typeof value === 'object' && typeof value.reason === 'string' ? value.reason : ''
        if (reason === 'bad-code') return t('pairFailBadCode')
        if (reason === 'not-found') return t('pairFailNotFound')
        if (reason === 'timeout') return t('pairFailTimeout')
        if (reason === 'http-error') return t('pairFailHttp')
        return t('pairFailUnknown', { detail: reason === '' ? t('relayUnknown') : reason })
      }

      /** Fold one /collab pair status payload into the state machine (missing fields degrade). */
      const applyPairStatus = (value) => {
        if (value === null || typeof value !== 'object') {
          setPairStatus(null)
          setPairState('unavailable')
          return
        }
        setPairStatus(value)
        if (value.ok === false) {
          setPairState('failed')
          return
        }
        if (value.paired === true) {
          setPairState('connected')
          return
        }
        setPairState(pairCodeRef.current === '' ? 'idle' : 'waiting')
      }

      const readPairStatus = async (sessionId) => {
        const value = await runCommand(commandsRef.current, sessionId, '/collab pair {"action":"status"}')
        if (workIdRef.current === sessionId) applyPairStatus(value)
        return value
      }

      const pairRotate = async () => {
        if (workId === undefined) return
        const sessionId = workId
        setPairBusy(true)
        setPairState('generating')
        setPairError(null)
        setPairMessage(null)
        try {
          const line = `/collab pair ${JSON.stringify({ action: 'rotate', ...(pairNtfy ? { ntfy: true } : {}) })}`
          const value = await runCommand(commandsRef.current, sessionId, line)
          if (workIdRef.current !== sessionId) return
          const code = value !== null && typeof value === 'object' && typeof value.code === 'string' ? normalizePairCode(value.code) : ''
          pairCodeRef.current = code
          setPairCode(code)
          setPairMeta(value !== null && typeof value === 'object' ? value : null)
          if (code === '') {
            setPairState('failed')
            setPairError(t('pairFailUnknown', { detail: t('relayUnknown') }))
            return
          }
          setPairState('waiting')
          setPairMessage(t('pairRotated'))
        } catch (cause) {
          if (workIdRef.current !== sessionId) return
          setPairState('failed')
          setPairError(t('pairFailUnknown', { detail: errorText(cause) }))
        } finally {
          setPairBusy(false)
        }
      }

      const pairRotateConfirmed = () => {
        if (pairBusy) return
        if (pairCodeRef.current !== '' && typeof window.confirm === 'function' && !window.confirm(t('pairConfirmRotate'))) return
        void pairRotate()
      }

      const pairRefresh = async () => {
        if (workId === undefined) return
        setPairBusy(true)
        setPairError(null)
        try {
          const value = await readPairStatus(workId)
          if (value !== null && typeof value === 'object' && value.paired === true) setPairMessage(t('pairJoinDone'))
        } catch (cause) {
          setPairStatus(null)
          setPairState('unavailable')
          setPairError(errorText(cause))
        } finally {
          setPairBusy(false)
        }
      }

      const pairJoin = async () => {
        if (workId === undefined) return
        const code = normalizePairCode(pairJoinDraft)
        if (code.length !== PAIR_CODE_LENGTH) {
          setPairError(t('pairJoinTooShort'))
          return
        }
        const sessionId = workId
        setPairBusy(true)
        setPairState('joining')
        setPairError(null)
        setPairMessage(null)
        try {
          const line = `/collab pair ${JSON.stringify({ action: 'join', code, ...(pairNtfy ? { ntfy: true } : {}) })}`
          const value = await runCommand(commandsRef.current, sessionId, line)
          if (workIdRef.current !== sessionId) return
          const joined = value !== null && typeof value === 'object' && value.ok !== false
            && (value.state === undefined || value.state === 'connected')
          if (joined) {
            setPairStatus({
              ok: true,
              paired: true,
              peer: value.peer ?? null,
              transport: typeof value.transport === 'string' ? value.transport : 'lan',
              room: value.room,
            })
            setPairState('connected')
            setPairMessage(t('pairJoinDone'))
            setPairJoinDraft('')
            await loadBoard(sessionId).catch(() => undefined)
            return
          }
          setPairState('failed')
          setPairError(pairFailText(value))
        } catch (cause) {
          if (workIdRef.current !== sessionId) return
          setPairState('failed')
          setPairError(t('pairFailUnknown', { detail: errorText(cause) }))
        } finally {
          setPairBusy(false)
        }
      }

      const pairUnpair = async () => {
        if (workId === undefined) return
        if (typeof window.confirm === 'function' && !window.confirm(t('pairConfirmUnpair'))) return
        const sessionId = workId
        setPairBusy(true)
        setPairError(null)
        setPairMessage(null)
        try {
          await runCommand(commandsRef.current, sessionId, '/collab pair {"action":"unpair"}')
          if (workIdRef.current !== sessionId) return
          pairCodeRef.current = ''
          setPairCode('')
          setPairMeta(null)
          setPairStatus(null)
          setPairState('idle')
          setPairMessage(t('pairUnpaired'))
          await loadBoard(sessionId).catch(() => undefined)
        } catch (cause) {
          if (workIdRef.current !== sessionId) return
          setPairError(errorText(cause))
        } finally {
          setPairBusy(false)
        }
      }

      /** Link one peer worker through the existing /collab remote link action. */
      const pairLinkWorker = async (row) => {
        if (workId === undefined || row === null || row === undefined) return
        const device = row.device !== '' ? row.device : pairPeerDeviceName
        if (device === '') {
          setPairError(t('remoteMissing'))
          return
        }
        const sessionId = workId
        setPairBusy(true)
        setPairError(null)
        setPairMessage(null)
        try {
          const line = `/collab remote ${JSON.stringify({ action: 'link', device, worker: row.alias, name: row.label === row.alias ? '' : row.label })}`
          await runCommand(commandsRef.current, sessionId, line)
          if (workIdRef.current !== sessionId) return
          setPairMessage(t('remoteLinkDone'))
          await loadBoard(sessionId).catch(() => undefined)
        } catch (cause) {
          if (workIdRef.current !== sessionId) return
          setPairError(errorText(cause))
        } finally {
          setPairBusy(false)
        }
      }

      /**
       * While a fresh pairing code is on screen, watch for the peer: at most 20 checks, 3s apart.
       * Bounded on purpose — the page does not poll for anything else.
       */
      React.useEffect(() => {
        if (pairState !== 'waiting' || workId === undefined) return undefined
        let cancelled = false
        let attempts = 0
        let handle = null
        const step = async () => {
          if (cancelled) return
          attempts += 1
          try {
            const value = await runCommand(commandsRef.current, workId, '/collab pair {"action":"status"}')
            if (cancelled || workIdRef.current !== workId) return
            if (value !== null && typeof value === 'object' && value.paired === true) {
              applyPairStatus(value)
              setPairMessage(t('pairJoinDone'))
              void loadBoard(workId).catch(() => undefined)
              return
            }
            if (value !== null && typeof value === 'object') setPairStatus(value)
          } catch {
            // Keep waiting; the manual "refresh status" button is still there.
          }
          if (!cancelled && attempts < PAIR_POLL_LIMIT) handle = setTimeout(step, PAIR_POLL_MS)
        }
        handle = setTimeout(step, PAIR_POLL_MS)
        return () => {
          cancelled = true
          if (handle !== null) clearTimeout(handle)
        }
      }, [pairState, workId])

      // ------------------------------------------------------------------- shares
      /** Tolerant reader for the host's share list: shares[] / items[] / a single share. */
      const shareRowsOf = (value) => {
        if (Array.isArray(value)) return value
        if (value === null || typeof value !== 'object') return null
        if (Array.isArray(value.shares)) return value.shares
        if (Array.isArray(value.items)) return value.items
        if (value.share !== null && typeof value.share === 'object') return [value.share]
        return null
      }

      const readShares = async (sessionId) => {
        try {
          const value = await runCommand(commandsRef.current, sessionId, '/collab share {"action":"list"}')
          if (workIdRef.current !== sessionId) return value
          const rows = shareRowsOf(value)
          setShares(rows === null ? [] : rows)
          setShareError(rows === null ? t('shareUnavailable') : null)
          return value
        } catch {
          if (workIdRef.current === sessionId) {
            setShares([])
            setShareError(t('shareUnavailable'))
          }
          return null
        }
      }

      const copyShareUrl = async (url) => {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard !== undefined && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(String(url))
            setShareError(null)
            setShareMessage(t('shareCopied'))
            return true
          }
        } catch {
          // fall through to the failure note
        }
        setShareError(t('pairCopyFailed'))
        return false
      }

      const shareStart = async () => {
        if (workId === undefined) return
        const sessionId = workId
        setShareBusy(true)
        setShareError(null)
        setShareMessage(null)
        try {
          // The host takes ttlMinutes (5..10080) and mode view|write; the UI keeps 1h/24h/7d.
          const ttlMinutes = shareTtl === '24h' ? 1440 : shareTtl === '7d' ? 10080 : 60
          const line = `/collab share ${JSON.stringify({ action: 'start', mode: shareMode === 'read' ? 'view' : 'write', ttlMinutes })}`
          const value = await runCommand(commandsRef.current, sessionId, line)
          if (workIdRef.current !== sessionId) return
          const url = value !== null && typeof value === 'object'
            ? (typeof value.url === 'string' && value.url !== ''
              ? value.url
              : value.share !== null && typeof value.share === 'object' && typeof value.share.url === 'string' ? value.share.url : '')
            : ''
          if (url === '') {
            setShareError(t('shareNoUrl'))
          } else {
            setShareUrl(url)
            await copyShareUrl(url)
            setShareMessage(t('shareStarted'))
          }
          await readShares(sessionId)
        } catch (cause) {
          if (workIdRef.current !== sessionId) return
          setShareError(errorText(cause))
        } finally {
          setShareBusy(false)
        }
      }

      const shareStop = async (id) => {
        if (workId === undefined) return
        const sessionId = workId
        setShareBusy(true)
        setShareError(null)
        setShareMessage(null)
        try {
          await runCommand(commandsRef.current, sessionId, `/collab share ${JSON.stringify({ action: 'stop', id })}`)
          if (workIdRef.current !== sessionId) return
          setShareMessage(t('shareStopped'))
          await readShares(sessionId)
        } catch (cause) {
          if (workIdRef.current !== sessionId) return
          setShareError(errorText(cause))
        } finally {
          setShareBusy(false)
        }
      }

      React.useEffect(() => {
        if (workId === undefined) return undefined
        let cancelled = false
        const load = async () => {
          try {
            const value = await runCommand(commandsRef.current, workId, '/collab share {"action":"list"}')
            if (cancelled || workIdRef.current !== workId) return
            const rows = shareRowsOf(value)
            setShares(rows === null ? [] : rows)
            setShareError(rows === null ? t('shareUnavailable') : null)
          } catch {
            if (cancelled || workIdRef.current !== workId) return
            setShares([])
            setShareError(t('shareUnavailable'))
          }
        }
        void load()
        return () => {
          cancelled = true
        }
      }, [workId])

      // ------------------------------------------- remote (peer) shares + in-card view
      /** Tolerant reader for {ok, peers:[{device,deviceName,shares:[...]}]}. */
      const remotePeersOf = (value) => {
        if (value === null || typeof value !== 'object') return null
        if (Array.isArray(value.peers)) return value.peers
        if (Array.isArray(value.devices)) return value.devices
        return null
      }

      const readRemoteShares = async (sessionId) => {
        try {
          const value = await runCommand(commandsRef.current, sessionId, '/collab share {"action":"remoteList"}')
          if (workIdRef.current !== sessionId) return
          const peers = remotePeersOf(value)
          setRemotePeers(peers === null ? [] : peers)
        } catch {
          if (workIdRef.current === sessionId) setRemotePeers([])
        }
      }

      const remoteSendErrorText = (value) => {
        const code = value !== null && typeof value === 'object' && typeof value.error === 'string' ? value.error : ''
        if (code === 'read-only') return t('shareRemoteReadOnly')
        if (code === 'unreachable') return t('shareRemoteUnreachable')
        return code === '' ? t('shareRemoteSendFailed') : `${t('shareRemoteSendFailed')} (${code})`
      }

      const sendRemoteShare = async () => {
        const text = remoteDraft.trim()
        if (text === '' || remoteOpenId === '' || workId === undefined) return
        const sessionId = workId
        setRemoteBusy(true)
        setRemoteError(null)
        try {
          const line = `/collab share ${JSON.stringify({ action: 'remoteSend', id: remoteOpenId, text })}`
          const value = await runCommand(commandsRef.current, sessionId, line)
          if (workIdRef.current !== sessionId) return
          if (value !== null && typeof value === 'object' && value.ok === false) {
            // Keep the draft: the person should not have to retype it.
            setRemoteError(remoteSendErrorText(value))
            return
          }
          setRemoteDraft('')
          if (remoteRefreshRef.current !== null) remoteRefreshRef.current()
        } catch (cause) {
          if (workIdRef.current !== sessionId) return
          setRemoteError(errorText(cause))
        } finally {
          setRemoteBusy(false)
        }
      }

      React.useEffect(() => {
        if (remoteOpenId === '' || workId === undefined) {
          remoteRefreshRef.current = null
          return undefined
        }
        const sessionId = workId
        let cancelled = false
        let timer = null
        remoteNextRef.current = 0
        remoteSeenRef.current = new Set()
        setRemoteEvents([])
        setRemoteMode('')
        setRemoteError(null)
        const load = async () => {
          try {
            const line = `/collab share ${JSON.stringify({ action: 'remoteRead', id: remoteOpenId, since: remoteNextRef.current })}`
            const value = await runCommand(commandsRef.current, sessionId, line)
            if (cancelled || workIdRef.current !== sessionId) return
            const rows = value !== null && typeof value === 'object' && Array.isArray(value.events) ? value.events : []
            const fresh = []
            for (const row of rows) {
              const key = row !== null && typeof row === 'object' && row.seq !== undefined ? String(row.seq) : ''
              if (key !== '') {
                if (remoteSeenRef.current !== null && remoteSeenRef.current.has(key)) continue
                if (remoteSeenRef.current !== null) remoteSeenRef.current.add(key)
              }
              fresh.push(row)
            }
            if (fresh.length > 0) setRemoteEvents((prev) => [...prev, ...fresh])
            if (value !== null && typeof value === 'object' && typeof value.next === 'number' && Number.isFinite(value.next)) {
              remoteNextRef.current = value.next
            }
            if (value !== null && typeof value === 'object' && typeof value.mode === 'string') setRemoteMode(value.mode)
          } catch (cause) {
            if (cancelled || workIdRef.current !== sessionId) return
            setRemoteError(errorText(cause))
          }
        }
        remoteRefreshRef.current = () => void load()
        const schedule = () => {
          timer = setTimeout(async () => {
            if (cancelled) return
            await load()
            if (!cancelled) schedule()
          }, REMOTE_VIEW_POLL_MS)
        }
        void load().then(() => {
          if (!cancelled) schedule()
        })
        return () => {
          cancelled = true
          remoteRefreshRef.current = null
          if (timer !== null) clearTimeout(timer)
        }
      }, [remoteOpenId, workId])

      const links = board !== null && Array.isArray(board.links) ? board.links : []
      const messageLang = board !== null && board.language === 'en' ? 'en' : 'zh'
      const associated = links.filter((link) => link.status === 'active' || link.mode === 'permanent')
      const activeLinks = links.filter((link) => link.status === 'active')
      const managed = workId === undefined ? [] : associated.filter((link) => link.manager === workId)
      const mine = workId === undefined ? undefined : associated.find((link) => link.worker === workId)
      const role = managed.length > 0 ? 'manager' : mine === undefined ? null : 'worker'
      const managerProject = managed.find((link) => typeof link.project === 'string' && link.project !== '')?.project ?? ''
      const peerChoices = sessions.filter((row) => row.id !== workId)

      /** Only worker conversations need the extra status read (the bar at the top of the page). */
      React.useEffect(() => {
        if (workId === undefined || role !== 'worker') {
          setWorkerStatus(null)
          return undefined
        }
        let cancelled = false
        const load = async () => {
          try {
            const value = await runCommand(commandsRef.current, workId, '/collab status')
            if (cancelled || workIdRef.current !== workId) return
            setWorkerStatus(value !== null && typeof value === 'object' ? value : null)
          } catch {
            if (!cancelled) setWorkerStatus(null)
          }
        }
        void load()
        return () => {
          cancelled = true
        }
      }, [workId, role])

      /** What the stage queue can pass as the worker parameter for one board link. */
      const stageRef = (link) => (typeof link.linkId === 'string' && link.linkId !== '' ? link.linkId : link.worker)
      const managedKey = managed.map((link) => stageRef(link)).join('|')
      React.useEffect(() => {
        if (managed.length === 0) return
        if (managed.some((link) => stageRef(link) === stageWorker)) return
        setStageWorker(stageRef(managed[0]))
      }, [managedKey, stageWorker])

      const stageLink = managed.find((link) => stageRef(link) === stageWorker) ?? (managed.length === 0 ? undefined : managed[0])
      const stageList = stageLink !== undefined && Array.isArray(stageLink.stages) ? stageLink.stages : []
      const stagePendingRound = stageLink !== undefined && stageLink.pending !== null && stageLink.pending !== undefined
      const stageHasActive = stageList.some((stage) => stage.status === 'active')
      const stageStartBlocked = stagePendingRound
        ? t('stageBlockedPending')
        : stageHasActive ? t('stageBlockedActive') : null
      const stageCompleteBlocked = stagePendingRound ? t('stageBlockedPending') : null
      /** Only the first pending stage may start; the host always dispatches the first one anyway. */
      const firstPendingIndex = stageList.findIndex((stage) => stage.status === 'pending')
      const stageStatusOf = (value) => {
        if (value === 'active') return { label: t('stageStatusActive'), color: 'var(--dsw-alias-state-success-primary)' }
        if (value === 'done') return { label: t('stageStatusDone'), color: 'var(--dsw-alias-label-secondary)' }
        if (value === 'failed') return { label: t('stageStatusFailed'), color: 'var(--dsw-alias-state-error-primary)' }
        return { label: t('stageStatusPending'), color: 'var(--dsw-alias-state-warn-primary)' }
      }
      /** Verdict badge for a finished stage; null on rows that never carried one (old data). */
      const stageVerdictOf = (stage) => {
        const verdict = typeof stage.verdict === 'string' ? stage.verdict : ''
        if (verdict === 'passed') return { label: t('stageVerdictPassed'), color: 'var(--dsw-alias-state-success-primary)' }
        if (verdict === 'rejected') return { label: t('stageVerdictRejected'), color: 'var(--dsw-alias-state-warn-primary)' }
        return null
      }
      const clearStages = () => {
        if (workId === undefined || stageLink === undefined) return
        if (!stageList.some((stage) => stage.status !== 'active')) return
        if (typeof window.confirm === 'function' && !window.confirm(t('confirmClearStages'))) return
        void runAction(`/collab stage ${JSON.stringify({ action: 'clear', worker: stageRef(stageLink) })}`, t('stageCleared'))
      }
      const runStage = (payload) => {
        if (workId === undefined || stageLink === undefined) return
        const line = `/collab stage ${JSON.stringify({ ...payload, worker: stageRef(stageLink) })}`
        const success = payload.action === 'remove'
          ? t('stageRemoved')
          : payload.action === 'complete'
            ? t('stageFinished')
            : payload.action === 'retry' ? t('stageRetried') : t('stageStarted')
        void runAction(line, success)
      }
      /** Submit the "rejected" verdict with an optional note (no browser prompt). */
      const submitStageReject = () => {
        const note = rejectNote.trim()
        setRejectStageId('')
        setRejectNote('')
        runStage({ action: 'complete', verdict: 'rejected', ...(note === '' ? {} : { note }) })
      }
      const addStage = () => {
        if (workId === undefined || stageLink === undefined) return
        const prompt = stagePrompt.trim()
        if (prompt === '') return
        const line = `/collab stage ${JSON.stringify({ action: 'add', worker: stageRef(stageLink), title: stageTitle.trim(), prompt, acceptance: stageAcceptance.trim() })}`
        setStageTitle('')
        setStagePrompt('')
        setStageAcceptance('')
        void runAction(line, t('stageAdded'))
      }

      const statusText = (value) => {
        if (value === 'done') return t('statusDone')
        if (value === 'partial') return t('statusPartial')
        if (value === 'blocked') return t('statusBlocked')
        return t('statusUnreported')
      }
      const formatWait = (seconds) => {
        if (typeof seconds !== 'number' || seconds < 0) return ''
        if (seconds < 60) return t('seconds', { count: seconds })
        if (seconds < 3600) return t('minutes', { count: Math.round(seconds / 60) })
        return t('hours', { count: Math.round(seconds / 360) / 10 })
      }
      /** Relative age for stage completion and the worker banner, empty when unknown. */
      const formatAgo = (ms) => {
        if (!Number.isFinite(ms) || ms < 0) return ''
        const seconds = Math.round(ms / 1000)
        if (seconds < 60) return t('workerAgoSeconds', { count: seconds })
        if (seconds < 3600) return t('workerAgoMinutes', { count: Math.round(seconds / 60) })
        return t('workerAgoHours', { count: Math.round(seconds / 360) / 10 })
      }
      const stateOf = (link) => {
        if (link.status !== 'active') return { label: t('finished'), color: 'var(--dsw-alias-label-secondary)' }
        if (link.workerRunning === true) return { label: t('runningNow'), color: 'var(--dsw-alias-state-success-primary)' }
        if (link.pending !== null && link.pending !== undefined) return { label: t('waiting'), color: 'var(--dsw-alias-state-warn-primary)' }
        return { label: t('idle'), color: 'var(--dsw-alias-state-idle-primary)' }
      }
      const roundText = (link) => {
        const base = `${t('round')} ${link.round} ${t('roundUnit')}`.trim()
        if (link.pending === null || link.pending === undefined) return base
        const wait = formatWait(link.waitedSeconds)
        return wait === '' ? base : `${base} · ${t('waited', { time: wait })}`
      }
      const reportText = (report) => {
        if (report === null || report === undefined) return ''
        const status = statusText(report.status)
        const summary = typeof report.summary === 'string' ? report.summary : ''
        return summary === '' ? t('reportLine', { status }) : t('reportLineSummary', { status, summary })
      }
      /** Normalised delivery state; the field is optional, so a missing or unknown one renders nothing. */
      const linkDelivery = (link) => {
        if (link === null || typeof link !== 'object') return null
        const value = link.delivery
        if (value === null || typeof value !== 'object') return null
        const state = typeof value.state === 'string' ? value.state : 'none'
        if (state !== 'pending' && state !== 'failed') return null
        return {
          state,
          attempts: Number.isFinite(value.attempts) ? value.attempts : 0,
          lastError: typeof value.lastError === 'string' ? value.lastError : '',
        }
      }
      const deliveryLine = (link) => {
        const delivery = linkDelivery(link)
        if (delivery === null) return null
        if (delivery.state === 'pending') {
          return h('div', { style: { ...S.badge, alignSelf: 'flex-start', color: 'var(--dsw-alias-state-warn-primary)' } }, t('deliveryPending', { attempts: delivery.attempts }))
        }
        const detail = delivery.lastError.trim()
        const text = detail === ''
          ? t('deliveryNoDetail')
          : t('deliveryFailed', { detail: detail.length > 120 ? `${detail.slice(0, 120)}…` : detail })
        return h('div', { style: { ...S.muted, color: 'var(--dsw-alias-state-error-primary)' } }, text)
      }
      /** Pending-round line, shared by the board row, the manager's worker row and the worker card. */
      const pendingRow = (pending) => (pending === null || pending === undefined
        ? null
        : h('p', { style: S.taskText }, pending.task))
      /** Latest-report line, shared by the same three places. */
      const reportRow = (report) => (report === null || report === undefined
        ? null
        : h('div', { style: S.muted }, reportText(report)))
      /**
       * One card header: title on the left (with optional chips beside it) and optional actions on the right.
       * Every card head goes through here so the cards cannot drift apart.
       */
      const cardHeadView = (title, actions, chips) => h('div', { style: S.cardHead },
        chips === undefined || chips === null || chips.length === 0
          ? h('h3', { style: S.cardTitle }, title)
          : h('div', { style: S.row }, h('h3', { style: S.cardTitle }, title), ...chips),
        actions === undefined || actions === null ? null : actions)
      /** The one non-card section heading on the page (above the current-conversation card). */
      const sectionTitleView = (text) => h('h3', { style: S.sectionTitle }, text)

      const starLink = h('a', {
        href: 'https://github.com/awa1231/dsh-collab-pair',
        target: '_blank',
        rel: 'noreferrer noopener',
        style: S.starLink,
      }, t('starLabel'))
      const header = h('div', { style: S.page },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' } },
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 } },
            h('h2', { style: S.title }, t('title')),
            h('p', { style: S.introText }, t('intro')),
          ),
          starLink,
        ),
        h('div', { style: S.card },
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 } },
            h('label', { style: S.label }, t('workSession'),
              h('select', {
                style: S.input,
                value: workId ?? '',
                disabled: busy || sessions.length === 0,
                onChange: (event) => setWorkId(event.target.value),
              },
              sessions.length === 0
                ? h('option', { value: '' }, t('noSessions'))
                : sessions.map((row) => h('option', { key: row.id, value: row.id }, `${row.title}${row.running && !boardStale ? ' · ●' : ''}`))),
            ),
            h('label', { style: S.label }, t('messageLanguage'),
              h('select', {
                style: S.input,
                value: board !== null && board.language === 'en' ? 'en' : 'zh',
                disabled: busy || workId === undefined,
                onChange: (event) => void changeLanguage(event.target.value),
              },
              h('option', { value: 'zh' }, t('langZh')),
              h('option', { value: 'en' }, t('langEn'))),
            ),
          ),
          h('p', { style: S.hint }, t('workSessionHint')),
          h('div', { style: S.row },
            h('button', { type: 'button', style: S.secondary, disabled: busy || workId === undefined, onClick: () => void refresh() }, t('refresh')),
            busy ? h('span', { style: S.muted }, t('busy')) : null,
          ),
        ),
      )

      const feedback = (error !== null || notice !== null)
        ? h('div', { style: S.card },
          error !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-error-primary)' } }, error) : null,
          notice !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-success-primary)' } }, notice) : null,
        )
        : null

      const quickGuide = h('div', { style: S.card },
        cardHeadView(t('guideTitle'), h('button', { type: 'button', style: S.secondary, onClick: () => setShowGuide(!showGuide) }, showGuide ? t('guideLess') : t('guideMore'))),
        h('ol', { style: { margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } },
          h('li', null, t('guideStep1')),
          h('li', null, t('guideStep2')),
          h('li', null, t('guideStep3')),
        ),
        showGuide ? h('p', { style: { ...S.hint, whiteSpace: 'pre-wrap', lineHeight: 1.75 } }, t('guideDetail')) : null,
      )

      const stateBadge = (state) => h('span', { style: { ...S.badge, color: state.color } }, state.label)

      const reminderText = (link) => (link.nudges > 0
        ? ` · ${t('reminder', { count: link.nudges, max: board !== null && typeof board.maxNudges === 'number' ? board.maxNudges : 3 })}`
        : '')
      const modeText = (link) => (link.mode === 'permanent' ? t('modePermShort') : t('modeTempShort'))

      const taskRow = (link) => {
        const state = stateOf(link)
        return h('div', { key: link.linkId, style: S.taskRow },
          h('div', { style: S.taskMain },
            h('div', { style: S.taskTitle }, link.workerTitle || link.worker),
            h('div', { style: S.mono }, link.worker),
            h('div', { style: S.muted },
              `${link.remote ? `${t('remoteLabel')} ${link.remote.device}/${link.remote.alias} · ` : ''}${link.managerTitle || link.manager} · ${roundText(link)}${reminderText(link)} · ${modeText(link)}`,
            ),
            pendingRow(link.pending),
            reportRow(link.lastReport),
          ),
          stateBadge(state),
        )
      }

      const relayModeText = (value) => (value === 'hub' ? t('relayHub') : value === 'ntfy' ? t('relayNtfy') : t('relayOff'))
      const relayTimeText = (value) => {
        if (typeof value !== 'string' || value === '') return t('relayNever')
        const time = new Date(value)
        return Number.isNaN(time.getTime()) ? value : time.toLocaleTimeString()
      }
      const relayReady = relayState !== null && typeof relayState === 'object' && relayState.mode !== 'off'
      const relayField = (value) => (busy || relayBusy || workId === undefined)
      /** The hub refuses tokens shorter than 8 characters or the literal "true", so warn before saving. */
      const relayTokenDraft = relayToken.trim()
      const relayTokenInvalid = relayTokenDraft !== '' && (relayTokenDraft.length < 8 || relayTokenDraft === 'true')
      const boardTimeText = boardReadAt === null ? '' : new Date(boardReadAt).toLocaleTimeString()
      const boardFreshness = boardReadAt === null
        ? null
        : h('span', {
          style: boardStale ? { ...S.badge, color: 'var(--dsw-alias-state-warn-primary)' } : S.muted,
        }, boardStale
          ? t('boardReadAtStale', { time: boardTimeText })
          : t('boardReadAt', { time: boardTimeText }))

      /** One source of truth for the board counters, so the collapsed and expanded headers agree. */
      const boardCounts = board === null
        ? null
        : {
          active: typeof board.activeCount === 'number' ? board.activeCount : activeLinks.length,
          total: typeof board.totalCount === 'number' ? board.totalCount : links.length,
        }
      const boardCountsView = h('span', { style: S.muted }, boardCounts === null
        ? t('loading')
        : t('boardSummary', { active: boardCounts.active, total: boardCounts.total }))

      // The host returns the relay status fields flat (index.js relayStatus()); a nested relayStatus
      // object is accepted too. A field the host does not send is shown as unknown, never as undefined.
      const relayStatus = relayState !== null && relayState.relayStatus !== null && typeof relayState.relayStatus === 'object'
        ? relayState.relayStatus
        : relayState
      const relayHasField = (key) => relayStatus !== null && typeof relayStatus === 'object' && key in relayStatus
      const relayModeOff = relayState === null || relayState.mode === 'off'
      const relayFailures = relayHasField('consecutiveFailures') && Number.isFinite(relayStatus.consecutiveFailures)
        ? relayStatus.consecutiveFailures
        : null
      /** Cumulative rate-limit hits; null when the host does not report them. */
      const relayRateLimitHits = relayHasField('rateLimitHits') && Number.isFinite(relayStatus.rateLimitHits)
        ? relayStatus.rateLimitHits
        : null
      const relayRateLimitedUntilText = relayHasField('rateLimitedUntil') && typeof relayStatus.rateLimitedUntil === 'string' && relayStatus.rateLimitedUntil !== ''
        ? relayStatus.rateLimitedUntil
        : ''
      const relayRateLimitedUntilMs = relayRateLimitedUntilText === '' ? Number.NaN : Date.parse(relayRateLimitedUntilText)
      /** Inside the host's rate-limit window: the relay is waiting, not connected. */
      const relayRateLimited = Number.isFinite(relayRateLimitedUntilMs) && relayRateLimitedUntilMs > Date.now()
      // Rate limiting outranks both "connected" and the failure count: it is the actionable cause.
      const relayHealth = relayStatus === null
        ? 'unknown'
        : relayRateLimited
          ? 'rate-limited'
          : relayFailures !== null && relayFailures >= RELAY_FAILURE_THRESHOLD
            ? 'reconnecting'
            : relayHasField('connected')
              ? (relayStatus.connected === true ? 'connected' : 'reconnecting')
              : 'unknown'
      const relayHealthLabel = relayHealth === 'connected'
        ? t('relayConnected')
        : relayHealth === 'rate-limited'
          ? t('relayRateLimited')
          : relayHealth === 'reconnecting' ? t('relayReconnecting') : t('relayUnknown')
      const relayHealthColor = relayHealth === 'connected'
        ? 'var(--dsw-alias-state-success-primary)'
        : relayHealth === 'reconnecting' || relayHealth === 'rate-limited'
          ? 'var(--dsw-alias-state-warn-primary)'
          : 'var(--dsw-alias-label-secondary)'
      const relayLastSuccessAt = relayHasField('lastSuccessfulPollAt') && typeof relayStatus.lastSuccessfulPollAt === 'string' && relayStatus.lastSuccessfulPollAt !== ''
        ? relayStatus.lastSuccessfulPollAt
        : ''
      const relayLegacyPollAt = relayHasField('lastPollAt') && typeof relayStatus.lastPollAt === 'string' ? relayStatus.lastPollAt : ''
      const relayErrorText = relayHasField('lastError') && typeof relayStatus.lastError === 'string' && relayStatus.lastError.trim() !== ''
        ? relayStatus.lastError
        : ''
      const relayErrorKnown = relayHasField('lastError')

      // ------------------------------------------------------------- pairing view
      const pairPeer = pairStatus !== null && typeof pairStatus === 'object' && pairStatus.peer !== null && pairStatus.peer !== undefined && typeof pairStatus.peer === 'object'
        ? pairStatus.peer
        : null
      const pairTransport = pairStatus !== null && typeof pairStatus === 'object' && typeof pairStatus.transport === 'string'
        ? pairStatus.transport
        : 'off'
      const pairPaired = pairState === 'connected' || (pairStatus !== null && typeof pairStatus === 'object' && pairStatus.paired === true)
      const ntfyAvailable = pairStatus !== null && typeof pairStatus === 'object' && typeof pairStatus.ntfyAvailable === 'boolean'
        ? pairStatus.ntfyAvailable
        : null
      const pairPeerDeviceName = pairPeer !== null && typeof pairPeer.deviceName === 'string' ? pairPeer.deviceName : ''
      const pairPeerAddress = pairPeer !== null && typeof pairPeer.address === 'string' ? pairPeer.address : ''
      const pairPeerPort = pairPeer !== null && Number.isFinite(pairPeer.port) ? pairPeer.port : null
      const pairTransportText = (value) => (value === 'lan' ? t('pairTransportLan') : value === 'ntfy' ? t('pairTransportNtfy') : t('pairTransportOff'))
      // LAN transport is direct, so "paired" already means connected; the ntfy path reuses the relay health.
      const pairHealthLabel = pairTransport === 'lan' ? t('relayConnected') : relayHealthLabel
      const pairHealthColor = pairTransport === 'lan' ? 'var(--dsw-alias-state-success-primary)' : relayHealthColor
      const pairCodeDisplay = formatPairCode(pairCode)
      const pairJoinDisplay = formatPairCode(pairJoinDraft)
      const pairJoinShort = pairJoinDraft !== '' && pairJoinDraft.length !== PAIR_CODE_LENGTH
      const pairMetaAddress = pairMeta !== null && typeof pairMeta === 'object' && typeof pairMeta.address === 'string' ? pairMeta.address : ''
      const pairMetaPort = pairMeta !== null && typeof pairMeta === 'object' && pairMeta.httpPort !== undefined ? pairMeta.httpPort : t('relayUnknown')
      // A host that is already paired still knows its current code, so it stays re-sharable after a reload.
      const pairStatusCode = pairStatus !== null && typeof pairStatus === 'object' && typeof pairStatus.code === 'string' && pairStatus.code !== ''
        ? formatPairCode(pairStatus.code)
        : ''
      /**
       * Peer workers may arrive as peer.workers / workers / peer.aliases. Anything missing degrades to
       * an empty list (the card then explains how to register an alias on the peer device).
       */
      const pairWorkerRows = (() => {
        const buckets = []
        if (pairPeer !== null && Array.isArray(pairPeer.workers)) buckets.push(...pairPeer.workers)
        if (pairStatus !== null && typeof pairStatus === 'object' && Array.isArray(pairStatus.workers)) buckets.push(...pairStatus.workers)
        if (pairPeer !== null && Array.isArray(pairPeer.aliases)) buckets.push(...pairPeer.aliases)
        const rows = []
        const seen = new Set()
        for (const entry of buckets) {
          let row = null
          if (typeof entry === 'string' && entry !== '') {
            row = { alias: entry, label: entry, device: pairPeerDeviceName, online: null }
          } else if (entry !== null && typeof entry === 'object') {
            const alias = typeof entry.alias === 'string' ? entry.alias : typeof entry.name === 'string' ? entry.name : ''
            if (alias !== '') {
              row = {
                alias,
                label: typeof entry.label === 'string' && entry.label !== '' ? entry.label : alias,
                device: typeof entry.device === 'string' && entry.device !== '' ? entry.device : pairPeerDeviceName,
                online: typeof entry.online === 'boolean' ? entry.online : null,
              }
            }
          }
          if (row === null || seen.has(row.alias)) continue
          seen.add(row.alias)
          rows.push(row)
        }
        return rows
      })()
      const remoteLinksByAlias = new Map()
      for (const link of links) {
        if (link.remote !== null && link.remote !== undefined && typeof link.remote === 'object' && typeof link.remote.alias === 'string') {
          remoteLinksByAlias.set(link.remote.alias, link)
        }
      }
      const pairSummaryText = pairPaired
        ? t('pairSummaryPaired', {
          device: pairPeerDeviceName === '' ? t('relayUnknown') : pairPeerDeviceName,
          transport: pairTransportText(pairTransport),
        })
        : pairState === 'waiting' ? t('pairSummaryWaiting') : t('pairSummaryIdle')

      const pairWorkerRowView = (row) => {
        const linked = remoteLinksByAlias.get(row.alias)
        const onlineText = row.online === null ? t('pairWorkerUnknown') : row.online ? t('pairWorkerOnline') : t('pairWorkerOffline')
        return h('div', { key: row.alias, style: S.worker },
          h('div', { style: S.workerMain },
            h('div', { style: S.workerName }, row.label),
            h('div', { style: S.mono }, `${row.alias}${row.device === '' ? '' : ` · ${row.device}`}`),
            h('div', { style: S.muted }, onlineText),
          ),
          linked === undefined
            ? h('button', {
              type: 'button',
              style: S.primary,
              disabled: busy || pairBusy || workId === undefined,
              onClick: () => void pairLinkWorker(row),
            }, t('pairWorkerLink'))
            : h('div', { style: S.row },
              h('span', { style: S.badge }, t('pairWorkerLinked')),
              h('button', {
                type: 'button',
                style: S.danger,
                disabled: busy || pairBusy,
                onClick: () => removeWorker(linked.worker),
              }, t('pairWorkerUnlink')),
            ),
        )
      }

      const relayStatusView = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
        h('div', { style: S.muted }, t('relayStatusTitle')),
        relayState === null
          ? h('div', { style: S.muted }, t('loading'))
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
            h('div', { style: S.row },
              h('span', { style: S.badge }, typeof relayState.mode === 'string' ? relayModeText(relayState.mode) : t('relayUnknown')),
              relayModeOff ? null : h('span', { style: { ...S.badge, color: relayHealthColor } }, relayHealthLabel),
            ),
            h('div', { style: S.muted }, t('relayStatusLine', {
              device: typeof relayState.device === 'string' && relayState.device !== '' ? relayState.device : t('relayUnknown'),
              room: typeof relayState.room === 'string' && relayState.room !== '' ? relayState.room : t('relayUnknown'),
            })),
            relayModeOff
              ? h('div', { style: S.muted }, t('relayOffNoData'))
              : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
                h('div', { style: S.muted }, relayLastSuccessAt !== ''
                  ? t('relayLastSuccessLine', { time: relayTimeText(relayLastSuccessAt) })
                  : relayLegacyPollAt !== ''
                    ? t('relayLastPollLine', { time: relayTimeText(relayLegacyPollAt) })
                    : t('relayLastSuccessLine', { time: t('relayUnknown') })),
                h('div', { style: S.muted }, relayFailures === null
                  ? t('relayFailureUnknown')
                  : t('relayFailureLine', { count: relayFailures })),
                h('div', { style: relayRateLimited ? { ...S.muted, color: 'var(--dsw-alias-state-warn-primary)' } : S.muted }, relayRateLimitHits === null
                  ? t('relayRateLimitUnknown')
                  : t('relayRateLimitLine', { count: relayRateLimitHits })),
                relayRateLimitedUntilText === ''
                  ? null
                  : h('div', { style: S.muted }, t('relayRateLimitUntil', { time: relayTimeText(relayRateLimitedUntilText) })),
                h('div', {
                  style: relayErrorText === '' ? S.muted : { ...S.muted, color: 'var(--dsw-alias-state-warn-primary)' },
                }, t('lastErrorLine', {
                  detail: relayErrorText !== '' ? relayErrorText : relayErrorKnown ? t('relayNoError') : t('relayUnknown'),
                })),
              ),
          ),
      )

      /** Manual hub / ntfy form: kept intact, only moved behind the advanced toggle. */
      const relayAdvancedBody = [
        h('h4', { style: S.cardTitle }, t('relayTitle')),
        h('p', { style: S.hint }, t('relayIntro')),
        h('label', { style: S.label }, t('relayModeLabel'),
          h('select', {
            style: S.input,
            value: relayMode,
            disabled: relayField(),
            onChange: (event) => setRelayMode(event.target.value),
          },
          h('option', { value: 'off' }, t('relayOff')),
          h('option', { value: 'hub' }, t('relayHub')),
          h('option', { value: 'ntfy' }, t('relayNtfy'))),
        ),
        relayMode === 'hub' ? h('p', { style: S.hint }, t('relayRiskHub')) : null,
        relayMode === 'ntfy' ? h('p', { style: S.hint }, t('relayRiskNtfy')) : null,
        relayMode === 'off' ? h('div', { style: S.hint }, t('relayOffHint')) : null,
        relayMode === 'hub'
          ? h('label', { style: S.label }, t('relayHubUrl'),
            h('input', {
              style: S.input,
              value: relayHubUrl,
              placeholder: 'https://hub.example.com',
              disabled: relayField(),
              onChange: (event) => setRelayHubUrl(event.target.value),
            }))
          : null,
        relayMode === 'hub' && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(relayHubUrl.trim())
          ? h('p', { style: S.hint }, t('relayLocalhostHint'))
          : null,
        relayMode === 'off'
          ? null
          : h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
            h('label', { style: { ...S.label, flex: 1, minWidth: 160 } }, t('relayRoom'),
              h('input', {
                style: S.input,
                value: relayRoom,
                placeholder: 'default',
                disabled: relayField(),
                onChange: (event) => setRelayRoom(event.target.value),
              })),
            h('label', { style: { ...S.label, flex: 1, minWidth: 160 } }, t('relayToken'),
              h('input', {
                type: 'password',
                style: S.input,
                value: relayToken,
                placeholder: relayState !== null && relayState.hasToken === true && relayToken === '' ? t('relayTokenKeep') : '',
                disabled: relayField(),
                onChange: (event) => setRelayToken(event.target.value),
              })),
          ),
        relayMode !== 'off' && relayTokenInvalid
          ? h('p', { style: { ...S.hint, color: 'var(--dsw-alias-state-warn-primary)' } }, t('relayTokenTooShort'))
          : null,
        h('label', { style: S.label }, t('relayDevice'),
          h('input', {
            style: S.input,
            value: relayDevice,
            disabled: relayField(),
            onChange: (event) => setRelayDevice(event.target.value),
          })),
        h('div', { style: S.hint }, t('relayDeviceHint')),
        relayMode === 'off' ? null : h('div', { style: S.hint }, t('relayTokenHint')),
        h('div', { style: S.row },
          h('button', { type: 'button', style: S.primary, disabled: relayField() || relayTokenInvalid, onClick: () => void saveRelay() }, t('relaySave')),
          h('button', { type: 'button', style: S.secondary, disabled: relayField() || !relayReady, onClick: () => void testRelay() }, t('relayTest')),
          relayBusy ? h('span', { style: S.muted }, t('busy')) : null,
        ),
        h('div', { style: S.hint }, t('relayTestHint')),
        relayStatusView,
        relayError !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-error-primary)' } }, relayError) : null,
        relayMessage !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-success-primary)' } }, relayMessage) : null,
        h('hr', { style: { border: 0, borderTop: '1px solid var(--dsw-alias-border-l1)', margin: '2px 0' } }),
        h('h4', { style: S.cardTitle }, t('aliasTitle')),
        h('p', { style: S.hint }, t('aliasHint')),
        relayReady ? null : h('p', { style: S.hint }, t('aliasOff')),
        h('div', { style: S.row },
          h('input', {
            style: { ...S.input, flex: 1, minWidth: 160 },
            value: aliasDraft,
            placeholder: t('aliasPlaceholder'),
            disabled: relayField() || !relayReady,
            onChange: (event) => setAliasDraft(event.target.value),
          }),
          h('button', {
            type: 'button',
            style: S.secondary,
            disabled: relayField() || !relayReady || aliasDraft.trim() === '',
            onClick: () => void registerAlias(),
          }, t('aliasRegister')),
        ),
        aliases.length === 0
          ? h('p', { style: S.hint }, t('aliasEmpty'))
          : aliases.map((record) => h('div', { key: String(record.alias), style: S.worker },
            h('div', { style: S.workerMain },
              h('div', { style: S.workerName }, record.alias),
              h('div', { style: S.mono }, record.session),
            ),
            h('button', {
              type: 'button',
              style: S.danger,
              disabled: relayField(),
              onClick: () => void removeAlias(record.alias),
            }, t('aliasRemove')),
          )),
        role === 'worker'
          ? null
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
            h('h4', { style: S.cardTitle }, t('remoteTitle')),
            h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap' } },
              h('label', { style: { ...S.label, flex: 1, minWidth: 120 } }, t('remoteDevice'),
                h('input', {
                  style: S.input,
                  value: remoteDevice,
                  disabled: relayField() || !relayReady,
                  onChange: (event) => setRemoteDevice(event.target.value),
                })),
              h('label', { style: { ...S.label, flex: 1, minWidth: 120 } }, t('remoteWorker'),
                h('input', {
                  style: S.input,
                  value: remoteWorker,
                  disabled: relayField() || !relayReady,
                  onChange: (event) => setRemoteWorker(event.target.value),
                })),
              h('label', { style: { ...S.label, flex: 1, minWidth: 120 } }, t('remoteName'),
                h('input', {
                  style: S.input,
                  value: remoteName,
                  disabled: relayField() || !relayReady,
                  onChange: (event) => setRemoteName(event.target.value),
                })),
            ),
            h('div', { style: S.row },
              h('button', {
                type: 'button',
                style: S.primary,
                disabled: relayField() || !relayReady || remoteDevice.trim() === '' || remoteWorker.trim() === '',
                onClick: () => void linkRemote(),
              }, t('remoteLink')),
            ),
          ),
      ]

      /** The pairing card: one code replaces the manual form, which stays under "advanced". */
      const pairBody = [
        pairState === 'unavailable' ? h('p', { style: S.hint }, t('pairUnavailable')) : null,
        pairPaired
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
            h('div', { style: S.row },
              h('span', { style: S.badge }, t('pairConnected')),
              h('span', { style: { ...S.badge, color: pairHealthColor } }, pairHealthLabel),
              h('span', { style: S.muted }, pairTransportText(pairTransport)),
              h('span', { style: S.muted }, t('pairPeerDevice', { device: pairPeerDeviceName === '' ? t('relayUnknown') : pairPeerDeviceName })),
            ),
            h('div', { style: S.muted }, t('pairPeerAddress', {
              address: pairPeerAddress === '' ? t('relayUnknown') : pairPeerAddress,
              port: pairPeerPort === null ? t('relayUnknown') : pairPeerPort,
            })),
            pairStatusCode === ''
              ? null
              : h('div', { style: S.row },
                h('span', { style: S.muted }, t('pairCodeLabel')),
                h('code', { style: S.pairCode }, pairStatusCode),
                h('button', {
                  type: 'button',
                  style: S.secondary,
                  disabled: workId === undefined,
                  onClick: () => void copyText(pairStatusCode, 'pairCopied'),
                }, t('pairCopyCode'))),
            h('h4', { style: S.cardTitle }, t('pairWorkersTitle')),
            pairWorkerRows.length === 0
              ? h('p', { style: S.hint }, t('pairWorkersEmpty'))
              : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } }, pairWorkerRows.map(pairWorkerRowView)),
            h('div', { style: S.row },
              h('button', {
                type: 'button',
                style: S.secondary,
                disabled: pairBusy || workId === undefined,
                onClick: () => void pairRotateConfirmed(),
              }, t('pairRegenerate')),
              h('button', {
                type: 'button',
                style: S.danger,
                disabled: pairBusy || workId === undefined,
                onClick: () => void pairUnpair(),
              }, t('pairUnpair')),
            ),
          )
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 10 } },
            pairState === 'joining'
              ? h('div', { style: S.row }, h('span', { style: S.muted }, t('pairJoining')))
              : pairState === 'waiting'
                ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
                  h('div', { style: S.muted }, t('pairCodeLabel')),
                  h('div', { style: S.row },
                    h('code', { style: S.pairCode }, pairCodeDisplay),
                    h('button', {
                      type: 'button',
                      style: S.secondary,
                      disabled: workId === undefined,
                      onClick: () => void copyText(pairCodeDisplay, 'pairCopied'),
                    }, t('pairCopyCode')),
                    h('button', {
                      type: 'button',
                      style: S.secondary,
                      disabled: pairBusy,
                      onClick: () => void pairRefresh(),
                    }, t('pairRefresh')),
                  ),
                  h('p', { style: S.hint }, t('pairCodeHint')),
                  pairMetaAddress === ''
                    ? null
                    : h('div', { style: S.muted }, t('pairAddressLine', { address: pairMetaAddress, port: pairMetaPort })),
                  h('div', { style: S.muted }, t('pairWaitingHint')),
                  h('div', { style: S.row },
                    h('button', {
                      type: 'button',
                      style: S.secondary,
                      disabled: pairBusy,
                      onClick: () => void pairRotateConfirmed(),
                    }, t('pairRegenerate')),
                  ),
                )
                : h('div', { style: S.row },
                  h('button', {
                    type: 'button',
                    style: S.primary,
                    disabled: pairBusy || workId === undefined,
                    onClick: () => void pairRotate(),
                  }, pairState === 'generating' ? t('pairGenerating') : t('pairGenerate')),
                ),
            h('label', { style: S.label }, t('pairJoinLabel'),
              h('input', {
                style: S.input,
                value: pairJoinDisplay,
                placeholder: t('pairJoinPlaceholder'),
                disabled: pairBusy || workId === undefined,
                onChange: (event) => {
                  setPairJoinDraft(normalizePairCode(event.target.value))
                  setPairError(null)
                },
              })),
            pairJoinShort
              ? h('p', { style: { ...S.hint, color: 'var(--dsw-alias-state-warn-primary)' } }, t('pairJoinTooShort'))
              : null,
            h('div', { style: S.row },
              h('button', {
                type: 'button',
                style: S.primary,
                disabled: pairBusy || pairJoinShort || workId === undefined,
                onClick: () => void pairJoin(),
              }, t('pairJoin')),
            ),
            h('label', { style: { ...S.label, flexDirection: 'row', alignItems: 'center', gap: 8 } },
              h('input', {
                type: 'checkbox',
                checked: pairNtfy,
                disabled: pairBusy || ntfyAvailable === false || workId === undefined,
                onChange: (event) => setPairNtfy(event.target.checked === true),
              }),
              h('span', null, t('pairNtfyToggle')),
            ),
            pairNtfy ? h('p', { style: S.hint }, t('pairNtfyHint')) : null,
            ntfyAvailable === false ? h('p', { style: S.hint }, t('pairNtfyUnavailable')) : null,
          ),
        pairError !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-error-primary)' } }, pairError) : null,
        pairMessage !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-success-primary)' } }, pairMessage) : null,
        h('div', { style: S.row },
          h('button', {
            type: 'button',
            style: S.secondary,
            disabled: workId === undefined,
            onClick: () => setShowAdvanced(!showAdvanced),
          }, showAdvanced ? t('advancedHide') : t('advancedOpen')),
        ),
        showAdvanced
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 } }, ...relayAdvancedBody)
          : null,
      ]

      const relayCard = h('div', { style: S.card },
        cardHeadView(t('pairTitle'), h('button', { type: 'button', style: S.secondary, onClick: () => setShowRelay(false) }, t('summaryCollapse'))),
        ...pairBody,
      )

      const stageRow = (stage, index) => {
        const status = stageStatusOf(stage.status)
        const stageId = typeof stage.id === 'string' ? stage.id : String(index)
        const isFirstPending = stage.status === 'pending' && index === firstPendingIndex
        const startBlockedReason = stageStartBlocked !== null
          ? stageStartBlocked
          : isFirstPending ? null : t('stageBlockedPrevious')
        const stageSummary = typeof stage.summary === 'string' ? stage.summary.trim() : ''
        const verdict = stage.status === 'done' ? stageVerdictOf(stage) : null
        const verdictNote = verdict !== null && typeof stage.verdictNote === 'string' ? stage.verdictNote.trim() : ''
        const completedAgo = verdict !== null && Number.isFinite(stage.completedAt) ? formatAgo(Date.now() - stage.completedAt) : ''
        const rejecting = stage.status === 'active' && rejectStageId === stageId
        return h('div', { key: stageId, style: S.taskRow },
          h('div', { style: S.taskMain },
            h('div', { style: S.taskTitle }, `${index + 1}. ${typeof stage.title === 'string' && stage.title !== '' ? stage.title : t('stageUntitled')}`),
            h('p', { style: S.taskText }, typeof stage.prompt === 'string' && stage.prompt !== '' ? stage.prompt : t('stagePromptEmpty')),
            stage.status === 'done' && stageSummary !== ''
              ? h('div', { style: S.muted }, stageSummary)
              : null,
            verdictNote === '' ? null : h('div', { style: S.muted }, t('stageVerdictNoteLine', { note: verdictNote })),
            completedAgo === '' ? null : h('div', { style: S.muted }, t('stageCompletedAt', { ago: completedAgo })),
            stage.status === 'failed' ? h('div', { style: S.hint }, t('stageRetryHint')) : null,
            rejecting
              ? h('div', { style: S.row },
                h('input', {
                  style: { ...S.input, flex: 1, minWidth: 160 },
                  value: rejectNote,
                  placeholder: t('stageRejectNoteLabel'),
                  disabled: busy,
                  onChange: (event) => setRejectNote(event.target.value),
                }),
                h('button', {
                  type: 'button',
                  style: S.primary,
                  disabled: busy || stageCompleteBlocked !== null,
                  onClick: submitStageReject,
                }, t('stageRejectSubmit')),
                h('button', {
                  type: 'button',
                  style: S.secondary,
                  disabled: busy,
                  onClick: () => {
                    setRejectStageId('')
                    setRejectNote('')
                  },
                }, t('stageRejectCancel')))
              : null,
          ),
          h('div', { style: S.row },
            h('span', { style: { ...S.badge, color: status.color } }, status.label),
            verdict === null ? null : h('span', { style: { ...S.badge, color: verdict.color } }, verdict.label),
            stage.status === 'pending'
              ? h('button', {
                type: 'button',
                style: S.secondary,
                disabled: busy || startBlockedReason !== null,
                title: startBlockedReason === null ? undefined : startBlockedReason,
                onClick: () => void runStage({ action: 'start' }),
              }, t('stageStart'))
              : null,
            stage.status === 'pending'
              ? h('button', { type: 'button', style: S.danger, disabled: busy, onClick: () => void runStage({ action: 'remove', index: index + 1 }) }, t('stageRemove'))
              : null,
            stage.status === 'active'
              ? h('button', {
                type: 'button',
                style: S.primary,
                disabled: busy || stageCompleteBlocked !== null,
                title: stageCompleteBlocked === null ? undefined : stageCompleteBlocked,
                onClick: () => void runStage({ action: 'complete', verdict: 'passed' }),
              }, t('stagePass'))
              : null,
            stage.status === 'active'
              ? h('button', {
                type: 'button',
                style: S.secondary,
                disabled: busy || stageCompleteBlocked !== null,
                title: stageCompleteBlocked === null ? undefined : stageCompleteBlocked,
                onClick: () => {
                  setRejectStageId(stageId)
                  setRejectNote('')
                },
              }, t('stageReject'))
              : null,
            stage.status === 'failed'
              ? h('button', {
                type: 'button',
                style: S.secondary,
                disabled: busy || stageCompleteBlocked !== null,
                title: stageCompleteBlocked === null ? undefined : stageCompleteBlocked,
                onClick: () => void runStage({ action: 'retry' }),
              }, t('stageRetry'))
              : null,
          ),
        )
      }

      const stageBody = managed.length === 0
        ? h('p', { style: S.emptyHint }, t('stageNoWorker'))
        : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 12 } },
          h('label', { style: S.label }, t('stageWorker'),
            h('select', {
              style: S.input,
              value: stageLink === undefined ? '' : stageRef(stageLink),
              disabled: busy,
              onChange: (event) => {
                setStageWorker(event.target.value)
                setStageTitle('')
                setStagePrompt('')
                setStageAcceptance('')
              },
            },
            managed.map((link) => h('option', { key: stageRef(link), value: stageRef(link) },
              link.remote !== null && link.remote !== undefined
                ? `${link.workerTitle || link.worker} · ${t('remoteLabel')}`
                : link.workerTitle || link.worker))),
          ),
          h('label', { style: S.label }, t('stageAddTitle'),
            h('input', {
              style: S.input,
              value: stageTitle,
              disabled: busy,
              onChange: (event) => setStageTitle(event.target.value),
            })),
          h('label', { style: S.label }, t('stagePrompt'),
            h('textarea', {
              style: { ...S.input, minHeight: 88, resize: 'vertical' },
              value: stagePrompt,
              disabled: busy,
              onChange: (event) => setStagePrompt(event.target.value),
            })),
          h('label', { style: S.label }, t('stageAcceptance'),
            h('textarea', {
              style: { ...S.input, minHeight: 56, resize: 'vertical' },
              value: stageAcceptance,
              disabled: busy,
              onChange: (event) => setStageAcceptance(event.target.value),
            })),
          h('div', { style: S.row },
            h('button', {
              type: 'button',
              style: S.primary,
              disabled: busy || stagePrompt.trim() === '',
              onClick: () => void addStage(),
            }, t('stageAdd')),
            h('button', {
              type: 'button',
              style: S.danger,
              disabled: busy || !stageList.some((stage) => stage.status !== 'active'),
              onClick: clearStages,
            }, t('stageClear')),
          ),
          stageList.length === 0
            ? h('p', { style: S.emptyHint }, t('stageEmpty'))
            : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
              stageStartBlocked === null ? null : h('p', { style: S.hint }, stageStartBlocked),
              stageList.map(stageRow)),
        )
      /** Collapsed stage card shows a one-line count instead of the whole form. */
      const stageFailedCount = stageList.filter((stage) => stage.status === 'failed').length
      const stageSummaryText = stageList.length === 0
        ? t('stageSummaryEmpty')
        : `${t('stageSummaryLine', {
          total: stageList.length,
          pending: stageList.filter((stage) => stage.status === 'pending').length,
          active: stageList.filter((stage) => stage.status === 'active').length,
          done: stageList.filter((stage) => stage.status === 'done').length,
        })}${stageFailedCount === 0 ? '' : t('stageSummaryFailed', { failed: stageFailedCount })}`
      const stageCard = role !== 'manager' ? null : h('div', { style: S.card },
        showStage
          ? cardHeadView(t('stageTitle'), h('div', { style: S.row },
            h('span', { style: S.muted }, t('stageIntro')),
            h('button', { type: 'button', style: S.secondary, onClick: () => setShowStage(false) }, t('summaryCollapse'))))
          : cardHeadView(t('stageTitle')),
        showStage
          ? stageBody
          : h('div', { style: S.row },
            h('span', { style: S.muted }, stageSummaryText),
            h('button', { type: 'button', style: S.secondary, onClick: () => setShowStage(true) }, t('summaryExpand'))),
      )

      const queueItems = queue !== null && typeof queue === 'object' && Array.isArray(queue.items) ? queue.items : []
      /** One null check for queue.active, used by both the start gate and the reset visibility. */
      const queueActive = queue !== null && queue.active !== null && queue.active !== undefined
      const queueCard = role === 'manager'
        ? null
        : h('div', { style: S.card },
          cardHeadView(t('queueTitle'), h('span', { style: S.badge }, queue !== null && queue.auto === false ? t('queuePaused') : t('queueAuto'))),
          h('p', { style: S.introText }, t('queueIntro')),
          queue !== null && typeof queue.lastError === 'string' && queue.lastError !== ''
            ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-error-primary)' } }, t('lastErrorLine', { detail: queue.lastError }))
            : null,
          queueSkipped
            ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-warn-primary)' } }, t('queueRefreshSkipped'))
            : null,
          h('label', { style: S.label }, t('queueAddTitle'),
            h('input', {
              style: S.input,
              value: queueTitle,
              disabled: queueBusy,
              onChange: (event) => setQueueTitle(event.target.value),
            })),
          h('label', { style: S.label }, t('queuePrompt'),
            h('textarea', {
              style: { ...S.input, minHeight: 88, resize: 'vertical' },
              value: queuePrompt,
              disabled: queueBusy,
              onChange: (event) => setQueuePrompt(event.target.value),
            })),
          h('div', { style: S.row },
            h('button', {
              type: 'button',
              style: S.primary,
              disabled: queueBusy || queuePrompt.trim() === '',
              onClick: () => void queueAction('add', { title: queueTitle.trim(), prompt: queuePrompt.trim() }),
            }, t('queueAdd')),
          ),
          h('div', { style: S.row },
            h('button', {
              type: 'button',
              style: S.secondary,
              disabled: queueBusy || queue === null || queueActive || !queueItems.some((item) => item.status === 'pending'),
              onClick: () => void queueAction('start'),
            }, t('queueStart')),
            h('button', {
              type: 'button',
              style: S.secondary,
              disabled: queueBusy || queue === null,
              onClick: () => void queueAction(queue !== null && queue.auto === false ? 'resume' : 'pause'),
            }, queue !== null && queue.auto === false ? t('queueResume') : t('queuePause')),
            h('button', {
              type: 'button',
              style: S.danger,
              disabled: queueBusy || queue === null || !queueItems.some((item) => item.status === 'pending'),
              onClick: () => void queueAction('clear'),
            }, t('queueClear')),
            queueActive || (queue !== null && typeof queue.lastError === 'string' && queue.lastError !== '')
              ? h('button', {
                type: 'button',
                style: S.secondary,
                disabled: queueBusy,
                onClick: () => void queueAction('reset'),
              }, t('queueReset'))
              : null,
          ),
          queueError !== null
            ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-error-primary)' } }, t('queueLoadFailedLine', { detail: queueError }))
            : queue === null
              ? h('p', { style: S.emptyHint }, t('loading'))
              : queueItems.length === 0
                ? h('p', { style: S.emptyHint }, t('queueEmpty'))
                : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
                  queueItems.map((item, index) => h('div', { key: item.id, style: S.worker },
                  h('div', { style: S.workerMain },
                    h('div', { style: S.workerName }, `${index + 1}. ${item.title || t('queueUntitled')}`),
                    item.status === 'failed'
                      ? h('span', { style: { ...S.badge, alignSelf: 'flex-start', color: 'var(--dsw-alias-state-error-primary)' } }, t('queueFailed'))
                      : null,
                    h('div', { style: S.muted }, `${item.status === 'pending' ? t('queuePending') : item.status === 'sent' ? t('queueSent') : item.status === 'failed' ? t('queueFailed') : t('queueDone')} · ${item.prompt}`),
                  ),
                  item.status === 'pending'
                    ? h('button', {
                      type: 'button',
                      style: S.danger,
                      disabled: queueBusy,
                      onClick: () => void queueAction('remove', { index: index + 1 }),
                    }, t('queueRemove'))
                    : null,
                )),
              ),
        )

      const groups = []
      const groupMap = new Map()
      for (const link of links) {
        const key = `${link.manager}\u0000${link.project || ''}`
        let group = groupMap.get(key)
        if (group === undefined) {
          group = { key, manager: link.manager, managerTitle: link.managerTitle || link.manager, project: link.project || '', links: [] }
          groupMap.set(key, group)
          groups.push(group)
        }
        group.links.push(link)
      }

      const boardCard = h('div', { style: S.card },
        cardHeadView(
          t('boardTitle'),
          h('button', { type: 'button', style: S.secondary, onClick: () => setShowBoard(false) }, t('summaryCollapse')),
          [boardCountsView, boardFreshness],
        ),
        board === null
          ? h('p', { style: S.emptyHint }, busy ? t('loading') : t('noTasks'))
          : links.length === 0
            ? h('p', { style: S.emptyHint }, t('noTasks'))
            : groups.map((group) => h('div', { key: group.key, style: { display: 'flex', flexDirection: 'column', gap: 8 } },
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' } },
                h('span', { style: { fontSize: 13, fontWeight: 600 } }, group.project || t('projectUnnamed')),
                h('span', { style: S.muted }, t('boardGroupManagerLine', { manager: group.managerTitle })),
              ),
              group.links.map(taskRow),
            )),
      )

      const workerRow = (link) => {
        const state = stateOf(link)
        return h('div', { key: link.linkId, style: S.worker },
          h('div', { style: S.workerMain },
            h('div', { style: S.workerName }, link.workerTitle || link.worker),
            h('div', { style: S.mono }, link.worker),
            h('div', { style: S.muted }, `${roundText(link)}${reminderText(link)} · ${modeText(link)}${link.remote ? ` · ${t('remoteLabel')}` : ''}`),
            pendingRow(link.pending),
            reportRow(link.lastReport),
            deliveryLine(link),
          ),
          h('div', { style: S.row },
            stateBadge(state),
            h('button', { type: 'button', style: S.danger, disabled: busy, onClick: () => removeWorker(link.worker) }, t('unlink')),
          ),
        )
      }

      const linkForm = h('div', { style: S.card },
        cardHeadView(t('linkTitle')),
        h('label', { style: S.label }, t('peer'),
          h('select', {
            style: S.input,
            value: peer,
            disabled: busy,
            onChange: (event) => setPeer(event.target.value),
          },
          h('option', { value: 'new' }, t('peerNew')),
          peerChoices.map((row) => h('option', { key: row.id, value: row.id }, row.title))),
        ),
        h('label', { style: S.label }, t('linkMode'),
          h('select', {
            style: S.input,
            value: mode,
            disabled: busy,
            onChange: (event) => setMode(event.target.value),
          },
          h('option', { value: 'temporary' }, t('modeTemporary')),
          h('option', { value: 'permanent' }, t('modePermanent'))),
        ),
        h('div', { style: S.row },
          h('button', { type: 'button', style: S.primary, disabled: busy, onClick: linkWorker }, t('link')),
        ),
        h('p', { style: S.hint }, t('workerPrefixHint')),
      )

      let currentCard
      if (sessions.length === 0) {
        currentCard = h('div', { style: S.card }, h('p', { style: S.emptyHint }, t('noSessions')))
      } else if (role === 'manager') {
        currentCard = h('div', { style: { display: 'flex', flexDirection: 'column', gap: 18 } },
          h('div', { style: S.card },
            h('div', { style: S.row },
              h('span', { style: S.badge }, t('managerTitle')),
            ),
            h('div', { style: S.row },
              h('span', { style: S.muted }, t('projectLine', { project: managerProject || t('projectUnnamed') })),
            ),
            h('div', { style: S.row },
              h('input', {
                style: { ...S.input, flex: 1 },
                value: projectDraft,
                placeholder: managerProject || t('projectUnnamed'),
                disabled: busy,
                onChange: (event) => setProjectDraft(event.target.value),
              }),
              h('button', { type: 'button', style: S.secondary, disabled: busy || projectDraft.trim() === '', onClick: saveProject }, t('projectSave')),
            ),
            managed.length === 0 ? h('p', { style: S.emptyHint }, t('noWorkers')) : managed.map(workerRow),
          ),
          linkForm,
        )
      } else if (role === 'worker' && mine !== undefined) {
        const pending = mine.pending
        currentCard = h('div', { style: S.card },
          h('div', { style: S.row },
            h('span', { style: S.badge }, t('workerTitle')),
            stateBadge(stateOf(mine)),
          ),
          h('div', { style: S.label }, t('managerTitle'),
            h('div', null, mine.managerTitle || mine.manager),
            h('div', { style: S.mono }, mine.manager),
          ),
          h('div', { style: S.muted }, roundText(mine)),
          pendingRow(pending),
          reportRow(mine.lastReport),
          deliveryLine(mine),
          h('p', { style: S.hint }, t('workerHint')),
          h('div', { style: S.row },
            h('button', { type: 'button', style: S.danger, disabled: busy, onClick: leaveCollaboration }, t('leave')),
          ),
        )
      } else {
        currentCard = linkForm
      }

      const workTitle = sessions.find((row) => row.id === workId)?.title
      /** Collapsed pairing card: one line about the pairing, not about the manual relay form. */
      const relaySummary = h('div', { style: S.card },
        cardHeadView(t('pairTitle')),
        h('div', { style: S.row },
          h('span', { style: S.muted }, pairSummaryText),
          h('button', { type: 'button', style: S.secondary, onClick: () => setShowRelay(true) }, t('summaryExpand')),
        ),
      )

      // The peer share list only refreshes while the advanced page is open, the pair is live and
      // no remote conversation is open (that view has its own 3s incremental read).
      React.useEffect(() => {
        if (workId === undefined || simpleMode || !pairPaired || remoteOpenId !== '') return undefined
        const sessionId = workId
        let cancelled = false
        let timer = null
        const run = async () => {
          await readRemoteShares(sessionId)
          if (!cancelled) timer = setTimeout(run, REMOTE_LIST_POLL_MS)
        }
        void run()
        return () => {
          cancelled = true
          if (timer !== null) clearTimeout(timer)
        }
      }, [workId, simpleMode, pairPaired, remoteOpenId])

      /** Share rows for the shared-conversation card; every missing field degrades to unknown. */
      const shareRows = Array.isArray(shares) ? shares : []
      // The host speaks view|write; read|send are kept as aliases for older payloads.
      const shareModeText = (value) => {
        if (value === 'view' || value === 'read') return t('shareModeRead')
        if (value === 'write' || value === 'send') return t('shareModeSend')
        return t('relayUnknown')
      }
      const shareExpiryText = (value) => {
        const ms = typeof value === 'number' && Number.isFinite(value)
          ? value
          : typeof value === 'string' && value !== '' ? Date.parse(value) : Number.NaN
        return t('shareExpires', { time: Number.isFinite(ms) ? new Date(ms).toLocaleString() : t('relayUnknown') })
      }
      const shareViewersText = (value) => t('shareViewers', { count: Number.isFinite(value) ? value : t('relayUnknown') })
      /** Flatten {peers:[{deviceName,shares:[...]}]} into rows while keeping the device name. */
      const remoteItems = []
      for (const peer of Array.isArray(remotePeers) ? remotePeers : []) {
        if (peer === null || typeof peer !== 'object') continue
        const device = typeof peer.deviceName === 'string' && peer.deviceName !== ''
          ? peer.deviceName
          : typeof peer.device === 'string' ? peer.device : ''
        for (const share of Array.isArray(peer.shares) ? peer.shares : []) {
          if (share === null || typeof share !== 'object') continue
          remoteItems.push({ device, share })
        }
      }
      const remoteDevices = []
      for (const item of remoteItems) {
        if (item.device !== '' && remoteDevices.indexOf(item.device) < 0) remoteDevices.push(item.device)
      }
      const remoteDeviceName = pairPeerDeviceName !== ''
        ? pairPeerDeviceName
        : remoteDevices.length > 0 ? remoteDevices[0] : t('relayUnknown')
      const remoteOpenTitle = (() => {
        for (const item of remoteItems) {
          if (typeof item.share.id === 'string' && item.share.id === remoteOpenId) {
            return typeof item.share.title === 'string' && item.share.title !== '' ? item.share.title : t('relayUnknown')
          }
        }
        return ''
      })()
      const remoteCanSend = remoteMode === 'write' || remoteMode === 'send'
      const remoteChatRole = (row) => {
        const role = row !== null && typeof row === 'object' && typeof row.role === 'string' ? row.role : ''
        if (role === 'user') return 'user'
        if (role === 'tool' || role === 'system') return 'tool'
        return 'assistant'
      }
      const remoteChatRow = (row, index) => {
        const role = remoteChatRole(row)
        const text = row !== null && typeof row === 'object' && typeof row.text === 'string' ? row.text : ''
        const seqKey = row !== null && typeof row === 'object' && row.seq !== undefined ? String(row.seq) : String(index)
        return h('div', { key: `${seqKey}-${role}`, style: role === 'user' ? S.chatRowUser : S.chatRowPeer },
          h('div', { style: role === 'user' ? S.chatUser : role === 'tool' ? S.chatTool : S.chatPeer }, text))
      }

      const shareCard = role === 'worker' ? null : h('div', { style: S.card },
        cardHeadView(t('shareTitle')),
        h('h4', { style: S.cardTitle }, t('shareMineTitle')),
        h('div', { style: S.row },
          h('label', { style: { ...S.label, flex: 1, minWidth: 120 } }, t('shareModeLabel'),
            h('select', {
              style: S.input,
              value: shareMode,
              disabled: shareBusy,
              onChange: (event) => setShareMode(event.target.value),
            },
            h('option', { value: 'read' }, t('shareModeRead')),
            h('option', { value: 'send' }, t('shareModeSend')))),
          h('label', { style: { ...S.label, flex: 1, minWidth: 120 } }, t('shareTtlLabel'),
            h('select', {
              style: S.input,
              value: shareTtl,
              disabled: shareBusy,
              onChange: (event) => setShareTtl(event.target.value),
            },
            h('option', { value: '1h' }, t('shareTtl1h')),
            h('option', { value: '24h' }, t('shareTtl24h')),
            h('option', { value: '7d' }, t('shareTtl7d')))),
        ),
        h('div', { style: S.row },
          h('button', {
            type: 'button',
            style: S.primary,
            disabled: shareBusy || workId === undefined,
            onClick: () => void shareStart(),
          }, t('shareNew')),
        ),
        shareUrl === ''
          ? null
          : h('div', { style: S.row },
            h('code', { style: { ...S.mono, fontSize: 12 } }, shareUrl),
            h('button', { type: 'button', style: S.secondary, onClick: () => void copyShareUrl(shareUrl) }, t('shareCopy'))),
        shareError !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-warn-primary)' } }, shareError) : null,
        shareMessage !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-success-primary)' } }, shareMessage) : null,
        shareRows.length === 0
          ? h('p', { style: S.emptyHint }, t('shareEmpty'))
          : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
            shareRows.map((row, index) => {
              const safe = row !== null && typeof row === 'object' ? row : {}
              const id = typeof safe.id === 'string' ? safe.id : typeof safe.shareId === 'string' ? safe.shareId : ''
              const url = typeof safe.url === 'string' ? safe.url : ''
              const mode = typeof safe.mode === 'string' ? safe.mode : ''
              return h('div', { key: id === '' ? String(index) : id, style: S.worker },
                h('div', { style: S.workerMain },
                  h('div', { style: S.workerName }, typeof safe.title === 'string' && safe.title !== '' ? safe.title : t('relayUnknown')),
                  h('div', { style: S.muted }, `${shareExpiryText(safe.expiresAt)} · ${shareViewersText(safe.viewers)}`),
                  url === '' ? null : h('div', { style: S.mono }, url),
                ),
                h('div', { style: S.row },
                  h('span', { style: S.badge }, shareModeText(mode)),
                  h('button', {
                    type: 'button',
                    style: S.secondary,
                    disabled: shareBusy || url === '',
                    onClick: () => void copyShareUrl(url),
                  }, t('shareCopy')),
                  h('button', {
                    type: 'button',
                    style: S.danger,
                    disabled: shareBusy || id === '',
                    onClick: () => void shareStop(id),
                  }, t('shareStop')),
                ),
              )
            })),
        pairPaired
          ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
            h('h4', { style: S.cardTitle }, t('shareRemoteTitle', { device: remoteDeviceName })),
            remoteItems.length === 0
              ? h('p', { style: S.emptyHint }, t('sharePeerEmpty'))
              : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8 } },
                remoteItems.map((item, index) => {
                  const share = item.share
                  const id = typeof share.id === 'string' ? share.id : ''
                  const title = typeof share.title === 'string' && share.title !== '' ? share.title : t('relayUnknown')
                  const mode = typeof share.mode === 'string' ? share.mode : ''
                  const showDevice = remoteDevices.length > 1 && item.device !== ''
                    && (index === 0 || remoteItems[index - 1].device !== item.device)
                  return h('div', { key: id === '' ? `remote-${index}` : id, style: { display: 'flex', flexDirection: 'column', gap: 4 } },
                    showDevice ? h('div', { style: S.muted }, t('sharePeerHeading', { device: item.device })) : null,
                    h('div', { style: S.worker },
                    h('div', { style: S.workerMain },
                      h('div', { style: S.workerName }, title),
                      h('div', { style: S.muted }, `${shareModeText(mode)} · ${shareExpiryText(share.expiresAt)}`),
                      share.reachable === false
                        ? h('div', { style: { ...S.muted, opacity: 0.6 } }, t('shareUnreachable'))
                        : null,
                    ),
                    h('div', { style: S.row },
                      h('button', {
                        type: 'button',
                        style: S.secondary,
                        disabled: id === '',
                        onClick: () => {
                          setRemoteError(null)
                          setRemoteOpenId((prev) => (prev === id ? '' : id))
                        },
                      }, t('shareOpen')),
                    ),
                  ))
                })),
            remoteOpenId === ''
              ? null
              : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, padding: 10, border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 10 } },
                h('div', { style: S.row },
                  h('span', { style: S.badge }, t('shareRemoteViewTitle')),
                  remoteOpenTitle === '' ? null : h('span', { style: S.muted }, remoteOpenTitle),
                  h('button', {
                    type: 'button',
                    style: S.secondary,
                    onClick: () => setRemoteOpenId(''),
                  }, t('shareRemoteClose')),
                ),
                remoteEvents.length === 0
                  ? h('p', { style: S.emptyHint }, t('shareRemoteNoMessages'))
                  : h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' } },
                    remoteEvents.map(remoteChatRow)),
                remoteError !== null
                  ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-error-primary)' } }, remoteError)
                  : null,
                remoteCanSend
                  ? h('div', { style: S.row },
                    h('input', {
                      style: { ...S.input, flex: 1, minWidth: 160 },
                      value: remoteDraft,
                      placeholder: t('shareRemotePlaceholder'),
                      disabled: remoteBusy,
                      onChange: (event) => setRemoteDraft(event.target.value),
                    }),
                    h('button', {
                      type: 'button',
                      style: S.primary,
                      disabled: remoteBusy || remoteDraft.trim() === '',
                      onClick: () => void sendRemoteShare(),
                    }, t('shareRemoteSend')))
                  : h('p', { style: S.hint }, t('shareRemoteReadOnly')),
              ),
          )
          : null,
      )

      const boardSummary = h('div', { style: S.card },
        cardHeadView(t('boardTitle'), undefined, [boardCountsView, boardFreshness]),
        h('div', { style: S.row },
          h('button', { type: 'button', style: S.secondary, onClick: () => setShowBoard(true) }, t('summaryExpand')),
        ),
      )

      /**
       * One-line worker banner: manager, round and how long ago the last report landed.
       * /collab status is consulted first; whatever it does not return falls back to the board link.
       */
      const workerBar = (() => {
        if (role !== 'worker' || mine === undefined) return null
        const managerTitle = mine.managerTitle || mine.manager || ''
        const round = Number.isFinite(mine.round) ? mine.round : 0
        const pending = mine.pending !== null && mine.pending !== undefined
        const report = mine.lastReport !== null && typeof mine.lastReport === 'object' ? mine.lastReport : null
        const statusReport = workerStatus !== null && typeof workerStatus === 'object'
          && workerStatus.lastReport !== null && typeof workerStatus.lastReport === 'object'
          ? workerStatus.lastReport
          : null
        const stamp = statusReport !== null && typeof statusReport.relayedAt === 'string'
          ? statusReport.relayedAt
          : report !== null && typeof report.relayedAt === 'string' ? report.relayedAt : ''
        const parsed = stamp === '' ? Number.NaN : Date.parse(stamp)
        const ago = Number.isFinite(parsed) ? formatAgo(Date.now() - parsed) : ''
        const text = pending
          ? t('workerBarPending', { manager: managerTitle, round })
          : report === null
            ? t('workerBarNoReport', { manager: managerTitle, round })
            : t('workerBarLine', { manager: managerTitle, round, ago: ago === '' ? t('relayUnknown') : ago })
        return h('div', { style: { ...S.card, flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 12px' } },
          h('span', { style: S.badge }, t('workerTitle')),
          h('span', { style: S.muted }, text),
          h('button', {
            type: 'button',
            style: S.secondary,
            disabled: workId === undefined,
            onClick: () => void copyWorkerId(),
          }, t('workerBarCopyId')),
          barCopy === 'copied' ? h('span', { style: S.muted }, t('pairCopied')) : null,
          barCopy === 'failed' ? h('span', { style: { ...S.muted, color: 'var(--dsw-alias-state-warn-primary)' } }, t('pairCopyFailed')) : null,
        )
      })()
      // ------------------------------------------------------- simple (default) view
      const simpleTitle = workTitle === undefined ? (workId === undefined ? t('relayUnknown') : workId) : workTitle
      const simpleRoleLabel = role === 'manager' ? t('simpleRoleManager') : role === 'worker' ? t('simpleRoleWorker') : t('simpleRoleNone')
      const simpleWaitingReview = role === 'manager' && managed.some((link) => (link.pending === null || link.pending === undefined)
        && link.lastReport !== null && link.lastReport !== undefined)
      const simpleActionLabel = role === 'worker'
        ? t('simpleActionView')
        : role === 'manager'
          ? (simpleWaitingReview ? t('simpleActionReview') : t('simpleActionDispatch'))
          : t('simpleActionLink')
      const simplePairLabel = pairPaired
        ? t('simplePairConnected', { device: pairPeerDeviceName === '' ? t('relayUnknown') : pairPeerDeviceName })
        : t('simplePairEntry')
      /** Pairing stays a three-step flow inside the page: entry -> generate or join -> code. */
      const simplePairChildren = []
      if (simplePairStep !== 'none') {
        if (pairPaired) {
          simplePairChildren.push(h('span', { style: S.muted }, pairPeerDeviceName === '' ? t('relayUnknown') : pairPeerDeviceName))
          simplePairChildren.push(h('button', {
            type: 'button',
            style: S.danger,
            disabled: pairBusy || workId === undefined,
            onClick: () => void pairUnpair(),
          }, t('pairUnpair')))
        } else if (simplePairStep === 'join') {
          simplePairChildren.push(h('input', {
            style: { ...S.input, flex: 1, minWidth: 160 },
            value: pairJoinDisplay,
            placeholder: t('pairJoinPlaceholder'),
            disabled: pairBusy || workId === undefined,
            onChange: (event) => setPairJoinDraft(normalizePairCode(event.target.value)),
          }))
          simplePairChildren.push(h('button', {
            type: 'button',
            style: S.primary,
            disabled: pairBusy || pairJoinShort || workId === undefined,
            onClick: () => void pairJoin(),
          }, t('pairJoin')))
          if (pairJoinShort) {
            simplePairChildren.push(h('span', { style: { ...S.hint, color: 'var(--dsw-alias-state-warn-primary)' } }, t('pairJoinTooShort')))
          }
        } else if (simplePairStep === 'code' && pairCodeDisplay !== '') {
          simplePairChildren.push(h('code', { style: S.pairCode }, pairCodeDisplay))
          simplePairChildren.push(h('button', {
            type: 'button',
            style: S.secondary,
            disabled: workId === undefined,
            onClick: () => void copyText(pairCodeDisplay, 'pairCopied'),
          }, t('pairCopyCode')))
          simplePairChildren.push(h('button', {
            type: 'button',
            style: S.secondary,
            disabled: pairBusy,
            onClick: () => void pairRotateConfirmed(),
          }, t('pairRegenerate')))
        } else {
          simplePairChildren.push(h('button', {
            type: 'button',
            style: S.primary,
            disabled: pairBusy || workId === undefined,
            onClick: () => {
              setSimplePairStep('code')
              void pairRotate()
            },
          }, t('pairGenerate')))
          simplePairChildren.push(h('button', {
            type: 'button',
            style: S.secondary,
            disabled: pairBusy || workId === undefined,
            onClick: () => setSimplePairStep('join'),
          }, t('pairJoinLabel')))
        }
      }
      if (simpleMode) {
        return h('div', { style: S.page },
          h('h2', { style: S.title }, t('title')),
          h('p', { style: S.hint }, t('simpleIntro')),
          h('p', { style: S.muted }, `${t('simpleStatusLine', { role: simpleRoleLabel, title: simpleTitle })}${relayRateLimited ? t('simpleRelayRateLimited') : ''}`),
          h('div', { style: S.row },
            h('button', {
              type: 'button',
              style: S.primary,
              disabled: workId === undefined || sessions.length === 0,
              onClick: () => {
                setSimpleMode(false)
                if (role === 'manager') setShowStage(true)
              },
            }, simpleActionLabel),
          ),
          h('div', { style: S.row },
            h('button', {
              type: 'button',
              style: S.secondary,
              disabled: workId === undefined,
              onClick: () => setSimplePairStep(simplePairStep === 'none' ? (pairPaired ? 'paired' : 'choose') : 'none'),
            }, simplePairLabel),
            ...simplePairChildren,
          ),
          h('div', { style: S.row },
            h('button', { type: 'button', style: S.secondary, onClick: () => setSimpleMode(false) }, t('simpleMore')),
          ),
          pairError !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-error-primary)' } }, pairError) : null,
          pairMessage !== null ? h('p', { style: { ...S.notice, color: 'var(--dsw-alias-state-success-primary)' } }, pairMessage) : null,
          feedback,
        )
      }
      return h('div', { style: S.page },
        header,
        h('div', { style: S.row },
          h('button', { type: 'button', style: S.secondary, onClick: () => setSimpleMode(true) }, t('simpleBack')),
        ),
        workerBar,
        feedback,
        quickGuide,
        sectionTitleView(workTitle === undefined ? t('currentTitle') : `${t('currentTitle')} · ${workTitle}`),
        currentCard,
        showRelay ? relayCard : relaySummary,
        shareCard,
        stageCard,
        queueCard,
        showBoard ? boardCard : boardSummary,
      )
    }

    const inject = ['slots', 'locale', 'remote', 'remote.commands']

    function apply(ctx) {
      const locale = ctx.locale
      if (locale !== undefined && typeof locale.register === 'function') {
        ctx.effect(() => locale.register(NS, MESSAGES), 'collab-pair: locale dictionaries')
      }
      const t = locale !== undefined && typeof locale.bind === 'function' ? locale.bind(NS) : (key) => key
      const boundT = locale !== undefined && typeof locale.bind === 'function' ? locale.bind(NS) : (key) => key
      const commands = ctx.remote !== undefined && ctx.remote !== null ? ctx.remote.commands : undefined

      /** Session context menu: make this conversation a manager with one fresh worker. */
      function SetManagerItem(props) {
        const [busy, setBusy] = React.useState(false)
        const menu = typeof props.useMenuOpenState === 'function' ? props.useMenuOpenState() : undefined
        /** Close the menu through whatever handle the owner hands us; older menus pass none. */
        const closeMenu = () => {
          if (typeof menu === 'function') {
            menu()
            return
          }
          if (Array.isArray(menu) && typeof menu[1] === 'function') {
            menu[1](false)
            return
          }
          if (menu === undefined || menu === null) return
          if (typeof menu.close === 'function') {
            menu.close()
            return
          }
          if (typeof menu.setOpen === 'function') menu.setOpen(false)
        }
        const setManager = async () => {
          if (busy) return
          closeMenu()
          const sessionId = typeof props.sessionId === 'string' ? props.sessionId : ''
          if (sessionId === '') return
          const answer = typeof window.prompt === 'function' ? window.prompt(boundT('menuWorkerName'), boundT('menuWorkerDefault')) : null
          if (answer === null) return
          const name = typeof answer === 'string' ? answer.trim() : ''
          setBusy(true)
          try {
            await runCommand(commands, sessionId, `/collab manage ${JSON.stringify(name === '' ? {} : { name })}`)
          } catch (cause) {
            const detail = cause instanceof Error ? cause.message : String(cause)
            if (typeof window.alert === 'function') window.alert(`${boundT('menuFailed')}\n${detail}`)
          } finally {
            setBusy(false)
          }
        }
        return h('button', {
          type: 'button',
          role: 'menuitem',
          disabled: busy,
          onClick: () => void setManager(),
          style: {
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            width: '100%',
            padding: '6px 10px',
            border: '1px solid transparent',
            borderRadius: 6,
            background: 'transparent',
            color: 'var(--dsw-alias-label-primary)',
            fontFamily: 'inherit',
            fontSize: 13,
            lineHeight: 1.4,
            textAlign: 'left',
            cursor: busy ? 'default' : 'pointer',
            opacity: busy ? 0.6 : 1,
          },
        }, boundT('menuSetManager'))
      }

      ctx.slots.inject('sidebar.workspaces.session.menu.item', () => ctx.slots.register({
        name: 'sidebar.workspaces.session.menu.item',
        id: 'collab-pair-set-manager',
        order: 20,
      }, (props) => h(SetManagerItem, { ...props, t: boundT })))

      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: 'collab-pair',
        order: 16,
        label: () => t('nav'),
        inject: () => ({ t, commands: ctx.remote.commands }),
      }, CollabSettings))
    }

    return { inject, apply }
  },
})
