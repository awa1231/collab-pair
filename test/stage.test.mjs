// Stage acceptance/retry contract tests.
//
// A real apply() + fake ctx + one link with three stages. The host-side stage
// API is exercised through the registered tools; prompt delivery is captured by
// a fake sessionController so "retry dispatched" is observable without an agent.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply } from '../index.js'
import { createFakeCtx } from './helpers/fake-ctx.mjs'

const MANAGER = 'session-stage-manager'
const WORKER = 'session-stage-worker'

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

async function createStageHost() {
  const fake = createFakeCtx({ storage: 'none' })
  const sessions = new Map([
    [MANAGER, { id: MANAGER, title: 'Stage manager' }],
    [WORKER, { id: WORKER, title: 'Stage worker', ownEvents: () => [] }],
  ])
  fake.ctx.sessions.get = (id) => sessions.get(id)
  fake.ctx.agents.get = (id) => (sessions.has(id) ? { id, status: 'idle' } : undefined)

  const prompts = []
  const sessionController = {
    prompt: async (payload) => {
      prompts.push(payload)
      return { turn: prompts.length }
    },
  }
  const originalGet = fake.ctx.get
  fake.ctx.get = (name) => (name === 'sessionController' ? sessionController : originalGet(name))

  withUnrefTimers(() => apply(fake.ctx, { addPrefix: false, reportBatching: false }))
  await tick()

  const tool = (name) => {
    const entry = fake.tools.find((candidate) => candidate.definition.name === name)
    assert.ok(entry, `${name} was not registered by apply()`)
    return entry.definition
  }

  await tool('collab_link').execute({ peer: WORKER, mode: 'temporary' }, { agent: { id: MANAGER } })
  for (const index of [1, 2, 3]) {
    await tool('collab_stage').execute(
      { action: 'add', title: `Stage ${index}`, prompt: `do stage ${index}`, acceptance: `accept ${index}` },
      { agent: { id: MANAGER } },
    )
  }

  /** Complete one worker turn with a collab_report call and let the relay clear pending. */
  async function finishTurn(linkId, turn) {
    const events = [
      { seq: 1, type: 'turn/start', data: { turn } },
      { seq: 2, type: 'user/message', data: { content: [{ type: 'text', text: `[[collab:${linkId}:r${turn}]] go` }] } },
      { seq: 3, type: 'assistant/message', data: { content: [{ type: 'text', text: 'done' }] } },
      { seq: 4, type: 'tool/call', data: { name: 'collab_report', arguments: JSON.stringify({ summary: `stage ${turn} done`, status: 'done' }) } },
    ]
    const session = { id: WORKER, ownEvents: () => events }
    const listener = fake.listeners.find((candidate) => candidate.event === 'session/event')
    assert.ok(listener, 'session/event listener was not registered by apply()')
    listener.handler(session, { type: 'turn/end', data: { turn, reason: { kind: 'completed' } }, seq: 4 })
    await tick(200)
  }

  return {
    fake,
    tool,
    prompts,
    finishTurn,
    run: async (rawInput) => {
      const command = fake.commands.find((candidate) => candidate.name === 'collab')
      assert.ok(command, '/collab was not registered')
      const result = await command.handler({ rawInput: String(rawInput).replace(/^\/collab\s+/, ''), agent: { id: MANAGER } })
      assert.equal(result.kind, 'success', `${rawInput} failed: ${result.text}`)
      return JSON.parse(result.text)
    },
  }
}

test('stage verdicts, completedAt and failed-stage retry', async (t) => {
  const host = await createStageHost()
  try {
    const stageTool = host.tool('collab_stage')
    const reportTool = host.tool('collab_report')

    const initial = await stageTool.execute({ action: 'list' }, { agent: { id: MANAGER } })
    const initialStage = initial.stages[0]
    if (!('verdict' in initialStage)) {
      t.todo('stage verdict/verdictNote/completedAt fields pending (owner: 架构测绘)')
      return
    }
    assert.equal(initialStage.verdict, null)
    assert.equal(initialStage.verdictNote, '')
    assert.equal(initialStage.completedAt, null)

    await stageTool.execute({ action: 'start' }, { agent: { id: MANAGER } })
    assert.ok(host.prompts.length >= 1, 'start must dispatch the first stage')
    const firstStatus = await host.tool('collab_status').execute({}, { agent: { id: MANAGER } })
    const firstLink = firstStatus.workers[0]
    assert.ok(firstLink.pending !== null)
    await reportTool.execute({ summary: 'stage 1 done', status: 'done' }, { agent: { id: WORKER } })
    await host.finishTurn(firstLink.linkId, firstLink.pending.round)

    await stageTool.execute(
      { action: 'complete', verdict: 'passed', note: 'looks good' },
      { agent: { id: MANAGER } },
    )
    const listed = await stageTool.execute({ action: 'list' }, { agent: { id: MANAGER } })
    const first = listed.stages[0]
    if (!('verdict' in first)) {
      t.todo('stage verdict/verdictNote/completedAt fields pending (owner: 架构测绘)')
      return
    }

    assert.equal(first.status, 'done')
    assert.equal(first.verdict, 'passed')
    assert.equal(first.verdictNote, 'looks good')
    assert.equal(typeof first.completedAt, 'number')

    // Stage 2 was auto-dispatched by complete(passed); finish its round before rejecting it.
    const secondAfterDispatch = listed.stages[1]
    assert.ok(['pending', 'active'].includes(secondAfterDispatch.status))
    const secondStatus = await host.tool('collab_status').execute({}, { agent: { id: MANAGER } })
    const secondLink = secondStatus.workers[0]
    assert.ok(secondLink.pending !== null)
    await reportTool.execute({ summary: 'stage 2 done', status: 'done' }, { agent: { id: WORKER } })
    await host.finishTurn(secondLink.linkId, secondLink.pending.round)

    // A retry with no failed stage must be rejected.
    await assert.rejects(
      async () => stageTool.execute({ action: 'retry' }, { agent: { id: MANAGER } }),
      'retry must reject when no stage is failed',
    )

    await stageTool.execute(
      { action: 'complete', verdict: 'rejected', note: 'acceptance failed' },
      { agent: { id: MANAGER } },
    )
    const afterReject = await stageTool.execute({ action: 'list' }, { agent: { id: MANAGER } })
    const second = afterReject.stages[1]
    assert.equal(second.status, 'failed')
    assert.equal(second.verdict, 'rejected')
    assert.equal(second.verdictNote, 'acceptance failed')

    const promptsBeforeRetry = host.prompts.length
    await stageTool.execute({ action: 'retry' }, { agent: { id: MANAGER } })
    const afterRetry = await stageTool.execute({ action: 'list' }, { agent: { id: MANAGER } })
    const retried = afterRetry.stages[1]
    assert.ok(['pending', 'active'].includes(retried.status), `unexpected retried status: ${retried.status}`)
    assert.ok(host.prompts.length > promptsBeforeRetry, 'retry must dispatch the failed stage again')
  } finally {
    await host.fake.dispose()
  }
})
