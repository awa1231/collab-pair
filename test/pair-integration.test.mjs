// Pairing integration: real UDP discovery + real hub, no UDP-capable CI assumed.
//
// Test 1 proves the discovery responder and the existing hub protocol can move
// one dispatch/report pair. Test 2 drives the real /collab command on two fake
// ctx hosts (code on A, join on B) and then the same dispatch/report over the
// embedded hub. Both tests skip by name when the environment has no usable UDP
// loopback/broadcast, instead of failing a clean runner.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { derivePairConfig, discoverPeer, encodePairCode, startPairResponder } from '../index.js'
import { startHub } from './helpers/hub-process.mjs'
import { createPairHost, freeUdpPort } from './helpers/pair-host.mjs'

function roomOf(code) {
  return derivePairConfig(code).room
}

function tokenOf(code) {
  return derivePairConfig(code).token
}

test('real LAN discovery + hub completes one dispatch/report', async (t) => {
  const generated = encodePairCode()
  const derived = derivePairConfig(generated.code)
  const udpPort = await freeUdpPort()
  const hub = await startHub({ token: derived.token })
  let responder
  try {
    responder = await startPairResponder(generated.code, {
      udpPort,
      httpPort: hub.port,
      ip: '127.0.0.1',
      instance: 'pair-integration-instance',
      deviceName: 'device-a',
    })
    const found = await discoverPeer(generated.code, { udpPort, timeoutMs: 3000 })
    if (!found.ok) {
      t.skip(`UDP discovery unavailable in this environment: ${found.reason}`)
      return
    }
    assert.equal(found.peer.address, '127.0.0.1')
    assert.equal(found.peer.port, hub.port)
    assert.equal(found.peer.deviceName, 'device-a')

    const sentDispatch = await hub.send({
      room: derived.room,
      from: 'device-b',
      to: 'device-a',
      type: 'dispatch',
      payload: { round: 1, task: 'pair transport smoke' },
    })
    assert.equal(sentDispatch.status, 200)
    assert.equal(sentDispatch.body.ok, true)

    const dispatchPoll = await hub.poll({ room: derived.room, device: 'device-a', since: 0 })
    assert.equal(dispatchPoll.body.messages.length, 1)
    assert.equal(dispatchPoll.body.messages[0].type, 'dispatch')

    const sentReport = await hub.send({
      room: derived.room,
      from: 'device-a',
      to: 'device-b',
      type: 'report',
      payload: { round: 1, text: 'done' },
    })
    assert.equal(sentReport.status, 200)
    const reportPoll = await hub.poll({ room: derived.room, device: 'device-b', since: 0 })
    assert.equal(reportPoll.body.messages.length, 1)
    assert.equal(reportPoll.body.messages[0].type, 'report')
  } finally {
    if (responder !== undefined) await responder.close()
    await hub.stop()
  }
  t.diagnostic('pair responder + hub dispatch/report exercised')
})

test('two fake ctx hosts: A generates a code, B joins, then dispatch/report', async (t) => {
  const udpPort = await freeUdpPort()
  const hostA = createPairHost({ pairUdpPort: udpPort })
  const hostB = createPairHost({ pairUdpPort: udpPort })
  try {
    const generated = await hostA.run('/collab pair {"action":"code"}')
    assert.equal(generated.ok, true)
    assert.match(String(generated.code), /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/)
    if (!Number.isSafeInteger(generated.httpPort) || generated.httpPort <= 0) {
      t.skip('embedded LAN hub unavailable; host fell back to ntfy')
      return
    }

    const joined = await hostB.run(`/collab pair ${JSON.stringify({ action: 'join', code: generated.code })}`)
    if (joined.transport !== 'lan') {
      t.skip(`LAN join unavailable in this environment: ${joined.reason ?? joined.transport}`)
      return
    }
    assert.equal(joined.ok, true)
    assert.equal(joined.state, 'connected')
    assert.ok(joined.peer !== null && typeof joined.peer === 'object')
    assert.equal(typeof joined.peer.address, 'string')
    assert.ok(joined.peer.address.length > 0)
    assert.ok(Number.isSafeInteger(joined.peer.port) && joined.peer.port > 0)

    const status = await hostB.run('/collab pair {"action":"status"}')
    assert.equal(status.paired, true)
    assert.equal(status.transport, 'lan')
    assert.ok(Array.isArray(status.workers), 'status.workers must be an array')
    if (status.peer !== null && status.peer !== undefined) {
      assert.ok(Array.isArray(status.peer.workers), 'peer.workers must mirror the worker list')
      for (const worker of status.peer.workers) {
        assert.equal(typeof worker.alias, 'string')
        assert.equal(typeof worker.label, 'string')
        assert.equal(typeof worker.device, 'string')
        assert.equal(typeof worker.online, 'boolean')
      }
    }

    const derived = derivePairConfig(generated.code)
    const base = `http://127.0.0.1:${generated.httpPort}`
    const headers = { authorization: `Bearer ${derived.token}`, 'content-type': 'application/json' }
    const dispatch = await fetch(`${base}/v1/send`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ room: derived.room, from: 'host', to: 'guest', type: 'dispatch', payload: { round: 1 } }),
    })
    assert.equal(dispatch.status, 200)
    assert.equal((await dispatch.json()).ok, true)

    const poll = await fetch(
      `${base}/v1/poll?room=${encodeURIComponent(derived.room)}&device=guest&since=0`,
      { headers },
    )
    assert.equal(poll.status, 200)
    const polled = await poll.json()
    const dispatches = polled.messages.filter((message) => message.type === 'dispatch')
    assert.equal(dispatches.length, 1)

    const report = await fetch(`${base}/v1/send`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ room: derived.room, from: 'guest', to: 'host', type: 'report', payload: { round: 1, text: 'done' } }),
    })
    assert.equal(report.status, 200)

    const managerPoll = await fetch(
      `${base}/v1/poll?room=${encodeURIComponent(derived.room)}&device=host&since=0`,
      { headers },
    )
    const managerBody = await managerPoll.json()
    const reports = managerBody.messages.filter((message) => message.type === 'report')
    assert.equal(reports.length, 1)
  } finally {
    await hostA.run('/collab pair {"action":"unpair"}').catch(() => undefined)
    await hostB.run('/collab pair {"action":"unpair"}').catch(() => undefined)
    await hostA.dispose()
    await hostB.dispose()
  }
  assert.equal(roomOf('01V2-3456-7895'), '7f133fa6dbc9daf5')
  assert.equal(tokenOf('01V2-3456-7895'), '3d104a5a538720e897a2d69edfdd726b')
  t.diagnostic('two fake ctx pairing + dispatch/report over the embedded hub')
})
