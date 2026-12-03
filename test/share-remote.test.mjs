// Remote-share tests: a seeded local pairing + local fake HTTP peer, no outside network.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { apply, encodePairCode, derivePairConfig } from '../index.js'
import { createFakeCtx } from './helpers/fake-ctx.mjs'
import { createPairHost } from './helpers/pair-host.mjs'
import { startHub } from './helpers/hub-process.mjs'

const ROOM = 'share-remote-room'
const HUB_TOKEN = 'r'.repeat(32)
const PEER = 'share-peer-a'
const SELF = 'share-peer-b'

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

async function waitFor(predicate, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    last = await predicate()
    if (last !== undefined && last !== null && last !== false) return last
    await tick(50)
  }
  throw new Error(`condition not met in ${timeoutMs}ms: ${String(last)}`)
}

async function startFakePeer() {
  const requests = []
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => { body += chunk })
    request.on('end', () => {
      const url = new URL(request.url ?? '/', 'http://peer.local')
      requests.push({
        method: request.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams.entries()),
        body,
      })
      response.setHeader('content-type', 'application/json')
      if (request.method === 'GET' && url.pathname.endsWith('/events')) {
        if (url.pathname.includes('/sh_bad/')) {
          response.statusCode = 500
          response.end('{"ok":false}')
          return
        }
        const since = Number(url.searchParams.get('since') ?? '0') || 0
        const events = since === 0
          ? [{ seq: 1, at: Date.now(), role: 'user', text: 'remote one' }]
          : [{ seq: 2, at: Date.now(), role: 'assistant', text: 'remote two' }]
        response.end(JSON.stringify({
          ok: true,
          share: { mode: 'write', title: 'Remote peer' },
          events,
          next: since === 0 ? 1 : 2,
        }))
        return
      }
      if (request.method === 'POST' && url.pathname.endsWith('/send')) {
        response.end(JSON.stringify({ ok: true, queued: true }))
        return
      }
      response.statusCode = 404
      response.end('{"ok":false,"error":"not-found"}')
    })
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return {
    port,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

/** Seed a paired guest record before apply() so the inbound announce check has a peer. */
async function createSeededHost(hub) {
  const fake = createFakeCtx({ storage: 'domain' })
  const facility = fake.ctx.get('storageDomain')
  const domain = await facility.open({ name: 'collab_pair_remote', tables: { state: {}, aliases: {} } })
  const generated = encodePairCode()
  const derived = derivePairConfig(generated.code)
  await domain.table('state').put('pair', {
    role: 'guest',
    id: derived.id,
    code: derived.code,
    transport: 'lan',
    peer: { address: '127.0.0.1', port: 1, instance: 'peer-seeded', deviceName: PEER },
    httpPort: null,
    instance: '',
    createdAt: Date.now(),
  })

  withUnrefTimers(() => apply(fake.ctx, {
    relayMode: 'hub',
    hubUrl: hub.base,
    hubToken: HUB_TOKEN,
    hubRoom: ROOM,
    deviceName: SELF,
    autoNudge: false,
    reportBatching: false,
  }))
  await tick(300)

  const command = fake.commands.find((candidate) => candidate.name === 'collab')
  assert.ok(command, '/collab was not registered')
  const run = async (rawInput) => {
    const result = await command.handler({
      rawInput: String(rawInput).replace(/^\/collab\s+/, ''),
      agent: { id: 'session-remote-share' },
    })
    assert.equal(result.kind, 'success', `${rawInput} failed: ${result.text}`)
    return JSON.parse(result.text)
  }
  return { fake, run, dispose: () => fake.dispose() }
}

function shareEntry(id, mode, peerPort, token = `${id}`.padEnd(48, 'x')) {
  return {
    id,
    title: `${mode} ${id}`,
    mode,
    url: `http://127.0.0.1:${peerPort}`,
    token,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

test('remoteList is empty when not paired', async () => {
  const host = createPairHost()
  try {
    const list = await host.run('/collab share {"action":"remoteList"}')
    assert.equal(list.ok, true)
    assert.deepEqual(list.peers, [])
  } finally {
    await host.dispose()
  }
})

test('announce, remoteList, remoteRead, remoteSend and failure mapping', { timeout: 60_000 }, async () => {
  const hub = await startHub({ token: HUB_TOKEN })
  const peer = await startFakePeer()
  const host = await createSeededHost(hub)
  try {
    const status = await host.run('/collab pair {"action":"status"}')
    assert.equal(status.paired, true)
    assert.equal(status.peer.deviceName, PEER)

    const empty = await host.run('/collab share {"action":"remoteList"}')
    assert.equal(empty.ok, true)
    assert.deepEqual(empty.peers, [])

    const shares = [
      shareEntry('sh_view', 'view', peer.port, 'v'.repeat(48)),
      shareEntry('sh_write', 'write', peer.port, 'w'.repeat(48)),
      shareEntry('sh_bad', 'view', peer.port, 'b'.repeat(48)),
    ]
    // Let the relay loop complete its initial /v1/head alignment; otherwise an
    // announce sent before the first poll is treated as history and skipped.
    await tick(3000)
    await hub.send({
      room: ROOM,
      from: PEER,
      to: SELF,
      type: 'share:announce',
      payload: { device: PEER, shares },
    })
    const listed = await waitFor(async () => {
      const value = await host.run('/collab share {"action":"remoteList"}')
      return value.peers.length > 0 ? value : undefined
    })
    assert.equal(listed.ok, true)
    const peerRow = listed.peers.find((row) => row.device === PEER || row.deviceName === PEER)
    assert.ok(peerRow, 'announced peer must be listed')
    assert.deepEqual(peerRow.shares.map((row) => row.id).sort(), ['sh_bad', 'sh_view', 'sh_write'])
    for (const row of peerRow.shares) {
      assert.equal(typeof row.id, 'string')
      assert.equal(typeof row.title, 'string')
      assert.ok(row.mode === 'view' || row.mode === 'write')
      assert.equal(typeof row.expiresAt, 'string')
      assert.equal(typeof row.url, 'string')
      assert.equal(typeof row.reachable, 'boolean')
    }
    const persisted = host.fake.tables.get('state')?.get('remote_shares')
    assert.ok(persisted !== undefined, 'announce must persist remote_shares')
    const persistedShares = persisted.items.flatMap((row) => row.shares)
    assert.equal(persistedShares.some((row) => row.id === 'sh_write' && row.token === 'w'.repeat(48)), true)

    // remoteRead passes token + since to the fake peer and returns its delta.
    const first = await host.run('/collab share {"action":"remoteRead","id":"sh_view","since":0}')
    assert.equal(first.ok, true)
    assert.equal(first.next, 1)
    assert.equal(first.mode, 'write')
    assert.deepEqual(first.events.map((event) => event.text), ['remote one'])
    const firstRequest = peer.requests.find((request) => request.path === '/s/sh_view/events' && request.query.since === '0')
    assert.ok(firstRequest, 'remoteRead must request since=0')
    assert.equal(firstRequest.query.t, 'v'.repeat(48))

    const second = await host.run('/collab share {"action":"remoteRead","id":"sh_view","since":1}')
    assert.equal(second.ok, true)
    assert.equal(second.next, 2)
    assert.deepEqual(second.events.map((event) => event.text), ['remote two'])
    const secondRequest = peer.requests.find((request) => request.path === '/s/sh_view/events' && request.query.since === '1')
    assert.ok(secondRequest, 'remoteRead must pass since=1')

    // A read-only share never reaches /send.
    const beforeSends = peer.requests.filter((request) => request.path.endsWith('/send')).length
    const readOnly = await host.run('/collab share {"action":"remoteSend","id":"sh_view","text":"nope"}')
    assert.equal(readOnly.ok, false)
    assert.equal(readOnly.error, 'read-only')
    assert.equal(peer.requests.filter((request) => request.path.endsWith('/send')).length, beforeSends)

    // A write share posts {t,text} to the fake peer.
    const sent = await host.run('/collab share {"action":"remoteSend","id":"sh_write","text":"from remotes"}')
    assert.equal(sent.ok, true)
    const sendRequest = peer.requests.find((request) => request.path === '/s/sh_write/send')
    assert.ok(sendRequest, 'remoteSend must POST to /send')
    assert.deepEqual(JSON.parse(sendRequest.body), { t: 'w'.repeat(48), text: 'from remotes' })

    const unknownRead = await host.run('/collab share {"action":"remoteRead","id":"sh_missing","since":0}')
    assert.equal(unknownRead.ok, false)
    assert.ok(['expired', 'not-found'].includes(unknownRead.error))
    const unknownSend = await host.run('/collab share {"action":"remoteSend","id":"sh_missing","text":"x"}')
    assert.equal(unknownSend.ok, false)
    assert.ok(['expired', 'not-found'].includes(unknownSend.error))

    // A 5xx from the peer is reported as unreachable, not a hang.
    const bad = await host.run('/collab share {"action":"remoteRead","id":"sh_bad","since":0}')
    assert.equal(bad.ok, false)
    assert.equal(bad.error, 'unreachable')

    // Only paired devices are accepted: an intruder announce must not appear.
    await hub.send({
      room: ROOM,
      from: 'intruder',
      to: SELF,
      type: 'share:announce',
      payload: { device: 'intruder', shares: [shareEntry('sh_intruder', 'view', peer.port)] },
    })
    await tick(300)
    const afterIntruder = await host.run('/collab share {"action":"remoteList"}')
    assert.equal(afterIntruder.peers.some((row) => row.device === 'intruder'), false)

    // A malformed announce (missing token) is dropped, so its id is not listed.
    await hub.send({
      room: ROOM,
      from: PEER,
      to: SELF,
      type: 'share:announce',
      payload: {
        device: PEER,
        shares: [{ id: 'sh_missing_token', title: 'missing', mode: 'view', url: `http://127.0.0.1:${peer.port}`, expiresAt: new Date(Date.now() + 3600000).toISOString() }],
      },
    })
    await tick(300)
    const afterMissing = await host.run('/collab share {"action":"remoteList"}')
    const allIds = afterMissing.peers.flatMap((row) => row.shares.map((share) => share.id))
    assert.equal(allIds.includes('sh_missing_token'), false)
    assert.equal(host.fake.tables.get('state')?.get('remote_shares'), undefined)
  } finally {
    await host.dispose()
    await peer.close()
    await hub.stop()
  }
})
