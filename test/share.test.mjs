// Shared-conversation contract tests: real apply() + fake ctx + local HTTP.
// No external network: the share server binds 127.0.0.1 and is stopped by dispose.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { apply } from '../index.js'
import { createFakeCtx } from './helpers/fake-ctx.mjs'

const SESSION = 'session-share-test'
const SOURCE_ROOT = fileURLToPath(new URL('..', import.meta.url))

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

async function createShareHost() {
  const fake = createFakeCtx({ storage: 'none' })
  const events = [
    { seq: 1, type: 'user/message', time: Date.now() - 2000, data: { content: [{ type: 'text', text: 'hello' }] } },
    { seq: 2, type: 'assistant/message', time: Date.now() - 1000, data: { content: [{ type: 'text', text: 'world' }] } },
  ]
  const session = {
    id: SESSION,
    title: 'Share contract session',
    ownEvents: () => events,
  }
  fake.ctx.sessions.get = (id) => (id === SESSION ? session : undefined)
  fake.ctx.agents.get = (id) => (id === SESSION ? { id, status: 'idle' } : undefined)

  const prompts = []
  const sessionController = {
    prompt: async (payload) => {
      prompts.push(payload)
      return { turn: prompts.length }
    },
  }
  const originalGet = fake.ctx.get
  fake.ctx.get = (name) => (name === 'sessionController' ? sessionController : originalGet(name))

  withUnrefTimers(() => apply(fake.ctx, { sharePort: 0, shareTtlMinutes: 5, autoNudge: false, reportBatching: false }))
  await tick()

  const command = fake.commands.find((candidate) => candidate.name === 'collab')
  assert.ok(command, '/collab command was not registered by apply()')
  const run = async (rawInput) => {
    const result = await command.handler({
      rawInput: String(rawInput).replace(/^\/collab\s+/, ''),
      agent: { id: SESSION },
    })
    assert.equal(result.kind, 'success', `${rawInput} failed: ${result.text}`)
    return JSON.parse(result.text)
  }
  return { fake, session, events, prompts, run, dispose: () => fake.dispose() }
}

function shareUrl(port, id, token) {
  return `http://127.0.0.1:${port}/s/${encodeURIComponent(id)}?t=${encodeURIComponent(token)}`
}

function eventsUrl(port, id, token, since = 0) {
  return `http://127.0.0.1:${port}/s/${encodeURIComponent(id)}/events?t=${encodeURIComponent(token)}&since=${since}`
}

async function httpGet(url) {
  return fetch(url, { signal: AbortSignal.timeout(8000), cache: 'no-store' })
}

async function httpPost(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
}

test('share start/page/events/send/modes/stop/ttl', { timeout: 60_000 }, async () => {
  const host = await createShareHost()
  try {
    const empty = await host.run('/collab share {"action":"status"}')
    assert.equal(empty.ok, true)
    assert.equal(empty.running, false)
    assert.deepEqual(empty.shares, [])

    const viewResult = await host.run('/collab share {"action":"start","mode":"view","ttlMinutes":5}')
    assert.equal(viewResult.ok, true)
    const view = viewResult.share
    assert.ok(view !== null && typeof view === 'object')
    assert.match(view.id, /^sh_[a-f0-9]{8,32}$/)
    assert.match(view.token, /^[a-f0-9]{48}$/)
    assert.equal(view.mode, 'view')
    assert.equal(view.sessionId, SESSION)
    assert.equal(view.title, 'Share contract session')
    assert.equal(typeof view.expiresAt, 'string')
    assert.ok(Number.isSafeInteger(view.port) && view.port > 0)
    assert.ok(view.url.includes(`/s/${view.id}?t=${view.token}`))

    const status = await host.run('/collab share {"action":"status"}')
    assert.equal(status.running, true)
    assert.equal(status.port, view.port)
    assert.equal(status.shares.some((row) => row.id === view.id), true)
    const listed = await host.run('/collab share {"action":"list"}')
    assert.equal(listed.shares.some((row) => row.id === view.id), true)

    const page = await httpGet(shareUrl(view.port, view.id, view.token))
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') ?? '', /text\/html/)
    const pageText = await page.text()
    assert.match(pageText, /<!doctype html>/i)
    assert.ok(pageText.includes('Shared conversation') || pageText.includes('共享对话'))

    const initial = await httpGet(eventsUrl(view.port, view.id, view.token, 0))
    assert.equal(initial.status, 200)
    const initialBody = await initial.json()
    assert.equal(initialBody.ok, true)
    assert.equal(initialBody.share.mode, 'view')
    assert.deepEqual(initialBody.events.map((event) => event.text), ['hello', 'world'])
    assert.equal(initialBody.events[0].role, 'user')
    assert.equal(initialBody.next, 2)
    for (const event of initialBody.events) {
      assert.equal(typeof event.seq, 'number')
      assert.equal(typeof event.at, 'number')
      assert.equal(typeof event.role, 'string')
      assert.equal(typeof event.text, 'string')
    }

    // A new session event is captured into the share and visible after `since`.
    const newEvent = {
      seq: 3,
      type: 'user/message',
      time: Date.now(),
      data: { content: [{ type: 'text', text: 'after start' }] },
    }
    host.events.push(newEvent)
    const listener = host.fake.listeners.find((candidate) => candidate.event === 'session/event')
    assert.ok(listener, 'session/event listener was not registered')
    listener.handler(host.session, newEvent)
    await tick()
    const delta = await httpGet(eventsUrl(view.port, view.id, view.token, 2))
    assert.equal(delta.status, 200)
    const deltaBody = await delta.json()
    assert.deepEqual(deltaBody.events.map((event) => event.text), ['after start'])
    assert.equal(deltaBody.next, 3)

    const viewSend = await httpPost(
      `http://127.0.0.1:${view.port}/s/${view.id}/send`,
      { t: view.token, text: 'must not inject' },
    )
    assert.equal(viewSend.status, 403)
    assert.equal(host.prompts.length, 0)

    const writeResult = await host.run('/collab share {"action":"start","mode":"write","ttlMinutes":5}')
    const write = writeResult.share
    assert.equal(write.mode, 'write')
    assert.equal(write.port, view.port)
    const writeSend = await httpPost(
      `http://127.0.0.1:${write.port}/s/${write.id}/send`,
      { t: write.token, text: 'from the viewer' },
    )
    assert.equal(writeSend.status, 200)
    const sent = await writeSend.json()
    assert.equal(sent.ok, true)
    assert.equal(sent.queued, true)
    assert.equal(host.prompts.length, 1)
    const deliveredText = host.prompts[0].content.map((block) => block.text).join('\n')
    assert.ok(deliveredText.includes('from the viewer'))
    assert.equal(host.prompts[0].sessionId, SESSION)

    const wrong = await httpGet(shareUrl(view.port, view.id, '0'.repeat(48)))
    assert.equal(wrong.status, 404)
    const wrongEvents = await httpGet(eventsUrl(view.port, view.id, '0'.repeat(48), 0))
    assert.equal(wrongEvents.status, 404)

    // Stop only the view share; the write share keeps the server alive, so the
    // stopped share must answer 404 rather than a connection error.
    const stopped = await host.run(`/collab share ${JSON.stringify({ action: 'stop', id: view.id })}`)
    assert.deepEqual(stopped.stopped, [view.id])
    const stoppedEvents = await httpGet(eventsUrl(view.port, view.id, view.token, 0))
    assert.equal(stoppedEvents.status, 404)

    // TTL minimum is 5 minutes. Move the injected clock forward instead of waiting.
    const realNow = Date.now
    const expiredAt = Date.now() + 6 * 60 * 1000
    Date.now = () => expiredAt
    try {
      const expired = await httpGet(shareUrl(write.port, write.id, write.token))
      assert.equal(expired.status, 404)
      const afterExpiry = await host.run('/collab share {"action":"status"}')
      assert.deepEqual(afterExpiry.shares, [])
    } finally {
      Date.now = realNow
    }
  } finally {
    await host.dispose()
  }
})

test('viewer.html, the bundled skill and its installer are in npm pack --dry-run (14 entries = 13 content + package.json)', { timeout: 60_000 }, () => {
  const output = execSync('npm pack --dry-run --json --ignore-scripts', {
    cwd: SOURCE_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  })
  const start = output.indexOf('[')
  const end = output.lastIndexOf(']')
  assert.ok(start >= 0 && end > start, 'npm pack did not return a JSON array')
  const report = JSON.parse(output.slice(start, end + 1))
  const files = report[0].files.map((file) => file.path)
  const viewerEntries = files.filter((file) => file === 'viewer.html')
  assert.equal(viewerEntries.length, 1, 'viewer.html must be packed exactly once')
  assert.ok(viewerEntries[0], 'viewer.html must be packed')
  const skillEntries = files.filter((file) => file === 'skills/collab-pair/SKILL.md')
  assert.equal(skillEntries.length, 1, 'skills/collab-pair/SKILL.md must be packed exactly once')
  const installerEntries = files.filter((file) => file === 'skills/install-skill.mjs')
  assert.equal(installerEntries.length, 1, 'skills/install-skill.mjs must be packed exactly once')
  assert.equal(files.length, 14)
  assert.equal(files.filter((file) => file !== 'package.json').length, 13)
})
