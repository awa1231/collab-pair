// Plugin assembly smoke tests: import index.js, hand apply() a fake ctx built
// from 07-harness-probe.md, and assert the registered surface without any DSH
// runtime. No tool execute() beyond collab_status is called.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply, inject } from '../index.js'
import { createFakeCtx } from './helpers/fake-ctx.mjs'

const EXPECTED_TOOLS = [
  'collab_sessions',
  'collab_link',
  'collab_worker_create',
  'collab_remote',
  'collab_dispatch',
  'collab_report',
  'collab_status',
  'collab_configure',
  'collab_project',
  'collab_stage',
  'collab_done',
  'collab_unlink',
]

const EXPECTED_GATED = [
  'collab_worker_create',
  'collab_dispatch',
  'collab_report',
  'collab_configure',
  'collab_project',
  'collab_stage',
  'collab_done',
  'collab_unlink',
]

/**
 * apply() schedules 1 x 60s interval and 5 x setTimeout recovery jobs.
 * Marking them unref() lets `node --test test/` exit without
 * --test-force-exit; the 60s interval is also cleared by dispose().
 */
function applyWithUnrefTimers(ctx) {
  const realSetTimeout = globalThis.setTimeout
  const realSetInterval = globalThis.setInterval
  globalThis.setTimeout = (fn, ms, ...args) => {
    const timer = realSetTimeout(fn, ms, ...args)
    timer.unref?.()
    return timer
  }
  globalThis.setInterval = (fn, ms, ...args) => {
    const timer = realSetInterval(fn, ms, ...args)
    timer.unref?.()
    return timer
  }
  try {
    return apply(ctx, {})
  } finally {
    globalThis.setTimeout = realSetTimeout
    globalThis.setInterval = realSetInterval
  }
}

function tick(ms = 40) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function statusTool(fake) {
  const tool = fake.tools.find((entry) => entry.definition.name === 'collab_status')
  assert.ok(tool, 'collab_status was not registered')
  return tool.definition
}

test('apply() registers 12 tools (8 gated), 1 command, 1 prompt section, 1 listener', async () => {
  const fake = createFakeCtx({ storage: 'none' })
  try {
    assert.doesNotThrow(() => applyWithUnrefTimers(fake.ctx))
    await tick()

    assert.equal(fake.tools.length, 12)
    assert.deepEqual(fake.tools.map((entry) => entry.definition.name).sort(), [...EXPECTED_TOOLS].sort())
    assert.equal(fake.tools.filter((entry) => typeof entry.options?.when === 'function').length, 8)
    assert.deepEqual(
      fake.tools.filter((entry) => typeof entry.options?.when === 'function').map((entry) => entry.definition.name).sort(),
      [...EXPECTED_GATED].sort(),
    )
    assert.equal(fake.commands.length, 1)
    assert.equal(fake.sections.length, 1)
    assert.equal(fake.sections[0].name, 'collab-pair')
    assert.equal(fake.listeners.length, 1)
    assert.equal(fake.listeners[0].event, 'session/event')
    assert.equal(fake.effects.length, 2)
    assert.deepEqual(inject, ['tools', 'systemPrompt', 'agents', 'sessions', 'commands'])
  } finally {
    await fake.dispose()
  }
})

test('collab_status falls back to memory without storageDomain', async () => {
  const fake = createFakeCtx({ storage: 'none' })
  try {
    applyWithUnrefTimers(fake.ctx)
    await tick()
    const result = await statusTool(fake).execute({}, { agent: { id: 'session-fixture' } })
    assert.equal(result.linked, false)
    assert.equal(result.storage, 'memory')
    assert.match(String(result.engine), /^collab-pair\//)
  } finally {
    await fake.dispose()
  }
})

test('collab_status reports memory when storageDomain.open() throws', async () => {
  const fake = createFakeCtx({ storage: 'failing' })
  try {
    applyWithUnrefTimers(fake.ctx)
    await tick(60)
    const result = await statusTool(fake).execute({}, { agent: { id: 'session-fixture' } })
    assert.equal(result.storage, 'memory')
    assert.ok(result.storageError, 'storageError should explain the fallback')
    assert.ok(fake.logs.some((line) => line.includes('storage')), 'a warning should be logged')
  } finally {
    await fake.dispose()
  }
})

test('collab_status reports ready when storageDomain is available', async () => {
  const fake = createFakeCtx({ storage: 'domain' })
  try {
    applyWithUnrefTimers(fake.ctx)
    await tick(60)
    const result = await statusTool(fake).execute({}, { agent: { id: 'session-fixture' } })
    assert.equal(result.storage, 'ready')
    assert.equal(fake.domainCount(), 2, 'local links domain + remote aliases/state domain')
    assert.ok(fake.tables.has('links'))
    assert.ok(fake.tables.has('aliases'))
    assert.ok(fake.tables.has('state'))
  } finally {
    await fake.dispose()
  }
})
