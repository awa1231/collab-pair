// hub.js protocol tests. They start the real HTTP server as a child process,
// so they exercise the same code path a user runs, and never edit hub.js.

import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freePort, startHub, waitForDown } from './helpers/hub-process.mjs'

let hub
before(async () => {
  hub = await startHub({ token: 'hub-test-token' })
})
after(async () => {
  if (hub !== undefined) await hub.stop()
})

function room(name) {
  return `${name}-${Math.random().toString(16).slice(2, 8)}`
}

function largeMessage() {
  return {
    room: room('size'),
    from: 'mgr',
    to: 'devA',
    type: 'dispatch',
    payload: { blob: 'x'.repeat(300 * 1024) },
  }
}

test('health is public; missing and wrong tokens are 401', async () => {
  const health = await hub.health()
  assert.equal(health.status, 200)
  assert.equal(health.body.ok, true)

  const missing = await hub.request('/v1/head?room=auth', { auth: false })
  assert.equal(missing.status, 401)
  assert.equal(missing.body.ok, false)

  const wrong = await hub.request('/v1/head?room=auth', {
    auth: false,
    headers: { authorization: 'Bearer definitely-wrong' },
  })
  assert.equal(wrong.status, 401)
  assert.equal(wrong.body.ok, false)
})

test('invalid room names are rejected with 400', async () => {
  const head = await hub.request(`/v1/head?room=${encodeURIComponent('bad room')}`)
  assert.equal(head.status, 400)

  const poll = await hub.request('/v1/poll?room=bad!&device=devA&since=0')
  assert.equal(poll.status, 400)

  const send = await hub.send({ room: 'bad room', from: 'a', to: 'b', type: 'x', payload: {} })
  assert.equal(send.status, 400)
})

test('send assigns increasing ids and poll returns them in order', async () => {
  const name = room('order')
  const ids = []
  for (let index = 0; index < 3; index += 1) {
    const sent = await hub.send({ room: name, from: 'mgr', to: 'devA', type: 'dispatch', payload: { index } })
    assert.equal(sent.status, 200)
    assert.equal(sent.body.ok, true)
    ids.push(sent.body.id)
  }
  assert.deepEqual(ids, [1, 2, 3])

  const head = await hub.head(name)
  assert.equal(head.status, 200)
  assert.equal(head.body.cursor, 3)

  const first = await hub.poll({ room: name, device: 'devA', since: 0 })
  assert.equal(first.status, 200)
  assert.deepEqual(first.body.messages.map((message) => message.id), [1, 2, 3])
  assert.equal(first.body.cursor, 3)

  const second = await hub.poll({ room: name, device: 'devA', since: 2 })
  assert.deepEqual(second.body.messages.map((message) => message.id), [3])

  const broadcast = await hub.send({ room: name, from: 'mgr', to: '*', type: 'done', payload: {} })
  assert.equal(broadcast.body.id, 4)
  const other = await hub.poll({ room: name, device: 'devB', since: 0 })
  assert.deepEqual(other.body.messages.map((message) => message.id), [4])
})

test('oversized body is rejected without a 5xx', async () => {
  const response = await hub.send(largeMessage())
  assert.ok(response.status === 400 || response.status === 413, `unexpected status ${response.status}`)
  assert.equal(response.body?.ok, false)
})

test('oversized body maps to 413 (target contract)', async (t) => {
  const response = await hub.send(largeMessage())
  if (response.status === 413) {
    assert.equal(response.body?.ok, false)
    return
  }
  if (response.status === 400 && /too large/i.test(String(response.body?.error ?? ''))) {
    t.todo('hub.js currently maps MAX_BODY overflow to 400; target is 413 (owner: 架构测绘)')
    return
  }
  assert.fail(`expected 413, got ${response.status}: ${JSON.stringify(response.body)}`)
})

test('TTL prune removes messages older than 15 minutes', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'collab-hub-clock-'))
  const clockFile = join(directory, 'offset')
  writeFileSync(clockFile, '0')
  const clockHub = await startHub({ token: 'hub-clock-token', clockFile })
  try {
    const name = room('ttl')
    const sent = await clockHub.send({ room: name, from: 'a', to: 'devA', type: 'dispatch', payload: { n: 1 } })
    assert.equal(sent.status, 200)

    const before = await clockHub.poll({ room: name, device: 'devA', since: 0 })
    assert.equal(before.body.messages.length, 1)

    // Move the hub clock 16 minutes forward; the next prune should drop it.
    writeFileSync(clockFile, String(16 * 60 * 1000))
    const head = await clockHub.head(name)
    assert.equal(head.status, 200)
    assert.equal(head.body.cursor, 1)

    // A new message keeps /v1/poll from long-polling; the old one must be gone.
    const sentSecond = await clockHub.send({ room: name, from: 'a', to: 'devA', type: 'dispatch', payload: { n: 2 } })
    assert.equal(sentSecond.body.id, 2)
    const after = await clockHub.poll({ room: name, device: 'devA', since: 0 })
    assert.deepEqual(after.body.messages.map((message) => message.id), [2])
  } finally {
    await clockHub.stop()
    rmSync(directory, { recursive: true, force: true })
  }
  t.diagnostic('TTL prune exercised through a Date.now() preload; hub.js was not modified')
})

test('P0-1: hub restart exposes an instance and lets a client re-align', async (t) => {
  const port = await freePort()
  const first = await startHub({ port, token: 'hub-restart-token' })
  let instance1
  try {
    const head1 = await first.head('restart')
    assert.equal(head1.status, 200)
    if (typeof head1.body.instance !== 'string' || head1.body.instance === '') {
      t.todo('P0-1 pending: hub.js has no instance/epoch yet; needs 架构测绘 A1')
      return
    }
    instance1 = head1.body.instance

    await first.send({ room: 'restart', from: 'mgr', to: 'devA', type: 'dispatch', payload: { round: 1 } })
    await first.send({ room: 'restart', from: 'mgr', to: 'devA', type: 'dispatch', payload: { round: 2 } })
    const before = await first.head('restart')
    assert.equal(before.body.cursor, 2)
  } finally {
    await first.stop()
    await waitForDown(first.base)
  }

  const second = await startHub({ port, token: 'hub-restart-token' })
  try {
    const head2 = await second.head('restart')
    assert.equal(head2.status, 200)
    assert.equal(typeof head2.body.instance, 'string')
    assert.notEqual(head2.body.instance, instance1)
    assert.equal(head2.body.cursor, 0, 'a restarted hub must start its cursor at 0')

    // The fixed client resets its persisted cursor to head2.cursor and polls.
    await second.send({ room: 'restart', from: 'mgr', to: 'devA', type: 'dispatch', payload: { round: 3 } })
    const polled = await second.poll({ room: 'restart', device: 'devA', since: head2.body.cursor })
    assert.deepEqual(polled.body.messages.map((message) => message.id), [1])
  } finally {
    await second.stop()
  }
})
