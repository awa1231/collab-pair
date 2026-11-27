// Contract test: pins the host payload fields that client.js renders.
//
// The Settings page is only as good as the host's payload: if a field is renamed
// or dropped on the host side, client.js silently degrades (a badge disappears,
// a stage summary never shows) without any error. These checks run the real
// apply() and the real /collab command surface, then assert the exact field
// names and value shapes client.js reads. A host-side rename turns this file red.
//
// The last test is the reverse assertion: it deliberately renames fields and
// requires the checkers to complain, so the suite can never pass vacuously.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'
import { createFakeCtx } from './helpers/fake-ctx.mjs'

const MANAGER = 'session-contract-manager'
const WORKER = 'session-contract-worker'
const DELIVERY_STATES = new Set(['none', 'pending', 'failed'])
const STAGE_STATES = new Set(['pending', 'active', 'done'])

/** ISO-8601 string, or null when the host has never seen that event. */
function isIsoOrNull(value) {
  return value === null || (typeof value === 'string' && value !== '' && !Number.isNaN(Date.parse(value)))
}

function isObject(value) {
  return value !== null && typeof value === 'object'
}

function throwIfProblems(problems, label) {
  if (problems.length > 0) throw new Error(`${label} contract violated: ${problems.join('; ')}`)
}

// --- the client's view of relay status (client.js relayStatusView) -------------
function relayContractProblems(payload) {
  const problems = []
  if (!isObject(payload)) return ['payload must be an object']
  if (typeof payload.connected !== 'boolean') problems.push('connected must be a boolean')
  if (!('lastSuccessfulPollAt' in payload) || !isIsoOrNull(payload.lastSuccessfulPollAt)) {
    problems.push('lastSuccessfulPollAt must be an ISO string or null')
  }
  if (!('consecutiveFailures' in payload) || !Number.isFinite(payload.consecutiveFailures)) {
    problems.push('consecutiveFailures must be a finite number')
  }
  if (!('lastError' in payload) || (payload.lastError !== null && typeof payload.lastError !== 'string')) {
    problems.push('lastError must be a string or null')
  }
  if (!('protocol' in payload) || (payload.protocol !== null && !Number.isFinite(payload.protocol))) {
    problems.push('protocol must be a number or null')
  }
  if (!('instance' in payload) || (payload.instance !== null && typeof payload.instance !== 'string')) {
    problems.push('instance must be a string or null')
  }
  if (!('rateLimitHits' in payload) || !Number.isFinite(payload.rateLimitHits)) {
    problems.push('rateLimitHits must be a finite number')
  }
  if (!('rateLimitedUntil' in payload) || !isIsoOrNull(payload.rateLimitedUntil)) {
    problems.push('rateLimitedUntil must be an ISO string or null')
  }
  if (!('pollIntervalMs' in payload) || !Number.isFinite(payload.pollIntervalMs)) {
    problems.push('pollIntervalMs must be a finite number')
  }
  return problems
}

// --- the client's view of one delivery (client.js deliveryLine) ----------------
function deliveryContractProblems(delivery) {
  const problems = []
  if (!isObject(delivery)) return ['delivery must be an object']
  if (!DELIVERY_STATES.has(delivery.state)) problems.push('state must be one of none|pending|failed')
  if (!('attempts' in delivery) || !Number.isFinite(delivery.attempts)) problems.push('attempts must be a finite number')
  if (!('lastError' in delivery) || (delivery.lastError !== null && typeof delivery.lastError !== 'string')) {
    problems.push('lastError must be a string or null')
  }
  if (!('nextRetryAt' in delivery) || !isIsoOrNull(delivery.nextRetryAt)) problems.push('nextRetryAt must be an ISO string or null')
  if (!('lastAttemptAt' in delivery) || !isIsoOrNull(delivery.lastAttemptAt)) problems.push('lastAttemptAt must be an ISO string or null')
  return problems
}

// --- the raw stage record carried on a board link (client.js stageRow) ---------
function stageContractProblems(stage) {
  const problems = []
  if (!isObject(stage)) return ['stage must be an object']
  if (typeof stage.id !== 'string' || stage.id === '') problems.push('id must be a non-empty string')
  if (typeof stage.title !== 'string') problems.push('title must be a string')
  if (!STAGE_STATES.has(stage.status)) problems.push('status must be one of pending|active|done')
  if (typeof stage.prompt !== 'string') problems.push('prompt must be a string')
  if ('summary' in stage && typeof stage.summary !== 'string') problems.push('summary must be a string when present')
  return problems
}

// --- the richer stage view returned by collab_stage action=list ----------------
function stageViewContractProblems(stage) {
  const problems = stageContractProblems(stage)
  if (!('summary' in stage) || typeof stage.summary !== 'string') problems.push('summary must always be a string')
  return problems
}

function withUnrefTimers(fn) {
  const realSetTimeout = globalThis.setTimeout
  const realSetInterval = globalThis.setInterval
  globalThis.setTimeout = (callback, ms, ...args) => {
    const timer = realSetTimeout(callback, ms, ...args)
    timer.unref?.()
    return timer
  }
  globalThis.setInterval = (callback, ms, ...args) => {
    const timer = realSetInterval(callback, ms, ...args)
    timer.unref?.()
    return timer
  }
  try {
    return fn()
  } finally {
    globalThis.setTimeout = realSetTimeout
    globalThis.setInterval = realSetInterval
  }
}

function tick(ms = 60) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Real plugin, fake DSH runtime: apply() against the shared fake ctx, then create
 * one link and one stage through the public tool surface so every payload below
 * is produced by the host instead of being hand-written here.
 */
async function createHost() {
  const fake = createFakeCtx({ storage: 'none' })
  const sessions = new Map([
    [MANAGER, { id: MANAGER, title: 'Contract manager' }],
    [WORKER, { id: WORKER, title: 'Contract worker' }],
  ])
  fake.ctx.sessions.get = (id) => sessions.get(id)
  fake.ctx.agents.get = (id) => (sessions.has(id) ? { id, status: 'idle' } : undefined)
  withUnrefTimers(() => apply(fake.ctx, { addPrefix: false }))
  await tick()

  const tool = (name) => {
    const entry = fake.tools.find((candidate) => candidate.definition.name === name)
    assert.ok(entry, `${name} was not registered by apply()`)
    return entry.definition
  }
  const command = fake.commands.find((candidate) => candidate.name === 'collab')
  assert.ok(command, 'the /collab command was not registered by apply()')
  const run = async (rawInput) => {
    const result = await command.handler({ rawInput, agent: { id: MANAGER } })
    assert.equal(result.kind, 'success', `${rawInput} failed: ${result.text}`)
    return JSON.parse(result.text)
  }

  await tool('collab_link').execute({ peer: WORKER, mode: 'temporary' }, { agent: { id: MANAGER } })
  await tool('collab_stage').execute(
    { action: 'add', title: 'Contract stage', prompt: 'pin the host fields' },
    { agent: { id: MANAGER } },
  )
  return { fake, tool, run }
}

test('tasks board keeps every field client.js renders', async () => {
  const host = await createHost()
  try {
    const board = await host.run('tasks')
    assert.equal(typeof board.ok, 'boolean')
    assert.equal(typeof board.generatedAt, 'string')
    assert.equal(typeof board.language, 'string')
    assert.equal(typeof board.activeCount, 'number')
    assert.equal(typeof board.totalCount, 'number')
    assert.equal(typeof board.maxNudges, 'number')
    assert.ok(Array.isArray(board.links), 'links must be an array')
    assert.equal(board.links.length, 1)

    const link = board.links[0]
    for (const key of ['linkId', 'manager', 'worker', 'status', 'mode']) {
      assert.equal(typeof link[key], 'string', `link.${key} must be a string`)
    }
    for (const key of ['managerTitle', 'workerTitle']) {
      assert.ok(link[key] === null || typeof link[key] === 'string', `link.${key} must be a string or null`)
    }
    assert.equal(typeof link.round, 'number')
    assert.equal(typeof link.workerRunning, 'boolean')
    assert.ok(link.pending === null || isObject(link.pending), 'link.pending must be an object or null')
    assert.ok(link.lastReport === null || isObject(link.lastReport), 'link.lastReport must be an object or null')
    assert.ok(Array.isArray(link.stages), 'link.stages must be an array')
    assert.ok(isObject(link.delivery), 'link.delivery must be an object')
    throwIfProblems(deliveryContractProblems(link.delivery), 'delivery')

    assert.equal(link.stages.length, 1)
    for (const stage of link.stages) throwIfProblems(stageContractProblems(stage), 'stage')
    assert.equal(link.stages[0].status, 'pending')
    assert.equal(typeof link.stages[0].prompt, 'string')
  } finally {
    await host.fake.dispose()
  }
})

test('relay status keeps every field client.js renders', async () => {
  const host = await createHost()
  try {
    const relay = await host.run('relay {"action":"get"}')
    throwIfProblems(relayContractProblems(relay), 'relay')
    // Spot checks with the exact types the page relies on today, so a failure names the field.
    assert.equal(typeof relay.connected, 'boolean')
    assert.equal(typeof relay.consecutiveFailures, 'number')
    assert.ok(relay.lastSuccessfulPollAt === null || typeof relay.lastSuccessfulPollAt === 'string')
    assert.ok(relay.lastError === null || typeof relay.lastError === 'string')
    assert.ok(relay.protocol === null || typeof relay.protocol === 'number')
    assert.ok(relay.instance === null || typeof relay.instance === 'string')
  } finally {
    await host.fake.dispose()
  }
})

test('stage view always carries a string summary', async () => {
  const host = await createHost()
  try {
    const listed = await host.tool('collab_stage').execute({ action: 'list' }, { agent: { id: MANAGER } })
    assert.ok(Array.isArray(listed.stages), 'stages must be an array')
    assert.equal(listed.stages.length, 1)
    for (const stage of listed.stages) throwIfProblems(stageViewContractProblems(stage), 'stage view')
    assert.equal(typeof listed.stages[0].summary, 'string')
    assert.equal(listed.stages[0].summary, '', 'an unfinished stage must expose summary ""')

    // The board path is the one client.js actually renders; its summary must stay a string when present.
    const board = await host.run('tasks')
    for (const stage of board.links[0].stages) {
      if ('summary' in stage) assert.equal(typeof stage.summary, 'string')
    }
  } finally {
    await host.fake.dispose()
  }
})

test('the checkers go red when the host renames a field', async () => {
  const host = await createHost()
  try {
    const relay = await host.run('relay {"action":"get"}')
    const board = await host.run('tasks')
    const listed = await host.tool('collab_stage').execute({ action: 'list' }, { agent: { id: MANAGER } })

    // Control: the untouched payloads pass, so the failures below come from the rename alone.
    throwIfProblems(relayContractProblems(relay), 'relay control')
    throwIfProblems(deliveryContractProblems(board.links[0].delivery), 'delivery control')
    throwIfProblems(stageViewContractProblems(listed.stages[0]), 'stage view control')

    // 1) relay: lastSuccessfulPollAt -> lastPollAt (the old flat name), instance -> instanceId
    const renamedRelay = { ...relay, lastPollAt: relay.lastSuccessfulPollAt, instanceId: relay.instance }
    delete renamedRelay.lastSuccessfulPollAt
    delete renamedRelay.instance
    assert.throws(() => throwIfProblems(relayContractProblems(renamedRelay), 'relay'), /lastSuccessfulPollAt/)
    assert.throws(() => throwIfProblems(relayContractProblems(renamedRelay), 'relay'), /instance/)

    // 2) delivery: attempts -> retries
    const renamedDelivery = { ...board.links[0].delivery, retries: board.links[0].delivery.attempts }
    delete renamedDelivery.attempts
    assert.throws(() => throwIfProblems(deliveryContractProblems(renamedDelivery), 'delivery'), /attempts/)

    // 3) stage view: summary removed (the field this round added)
    const renamedStage = { ...listed.stages[0] }
    delete renamedStage.summary
    assert.throws(() => throwIfProblems(stageViewContractProblems(renamedStage), 'stage view'), /summary/)
  } finally {
    await host.fake.dispose()
  }
})
