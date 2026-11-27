// Optional live ntfy.sh tests. They are skipped by default so `node --test test/`
// never touches the network; run them deliberately with RUN_NTFY=1.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { derivePairConfig } from '../index.js'
import { createPairHost, freeUdpPort } from './helpers/pair-host.mjs'

const RUN_NTFY = process.env.RUN_NTFY === '1'
const SKIP_REASON = '需要公网访问 ntfy.sh；本地手动跑 RUN_NTFY=1 node --test test/ntfy-optional.test.mjs'
const NTFY_ORIGIN = 'https://ntfy.sh'
const CHUNK_SIZE = 2400
const NETWORK_TIMEOUT_MS = 120_000
const WAIT_MS = 35_000

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function topicFor(room, token) {
  const digest = createHash('sha256').update(`${room}:${token}`).digest('hex')
  return `collab-${digest.slice(0, 32)}`
}

async function occupyUdpPort(port) {
  const socket = createSocket({ type: 'udp4', reuseAddr: false })
  await new Promise((resolve, reject) => {
    socket.once('error', reject)
    socket.bind(port, '0.0.0.0', resolve)
  })
  return socket
}

function closeUdpPort(socket) {
  if (socket === null || socket === undefined) return Promise.resolve()
  return new Promise((resolve) => {
    try {
      socket.close(() => resolve())
    } catch {
      resolve()
    }
  })
}

/** One poll of the ntfy JSON stream, returned as parsed events. */
async function ntfyEvents(topic) {
  const response = await fetch(
    `${NTFY_ORIGIN}/${encodeURIComponent(topic)}/json?poll=1&since=10m`,
    { signal: AbortSignal.timeout(30_000) },
  )
  if (!response.ok) throw new Error(`ntfy poll failed: HTTP ${response.status}`)
  const text = await response.text()
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    })
    .filter((event) => event !== null)
}

/** Reassemble one envelope per chunk id; incomplete groups are ignored. */
function ntfyEnvelopes(events) {
  const groups = new Map()
  for (const event of events) {
    if (event?.event !== 'message' || typeof event.message !== 'string') continue
    let chunk
    try {
      chunk = JSON.parse(event.message)
    } catch {
      continue
    }
    if (chunk === null || typeof chunk !== 'object' || chunk.v !== 1) continue
    if (typeof chunk.id !== 'string' || !Number.isSafeInteger(chunk.part) || !Number.isSafeInteger(chunk.of)) continue
    const entry = groups.get(chunk.id) ?? { of: chunk.of, parts: new Map() }
    entry.parts.set(chunk.part, typeof chunk.data === 'string' ? chunk.data : '')
    groups.set(chunk.id, entry)
  }
  const envelopes = []
  for (const entry of groups.values()) {
    if (entry.parts.size !== entry.of) continue
    const joined = []
    for (let part = 1; part <= entry.of; part += 1) joined.push(entry.parts.get(part) ?? '')
    try {
      envelopes.push(JSON.parse(Buffer.from(joined.join(''), 'base64').toString('utf8')))
    } catch {
      // one malformed group must not hide the others
    }
  }
  return envelopes
}

/** Publish one envelope using the host's 2400-char chunk protocol. */
async function publishChunked(topic, envelope) {
  const encoded = Buffer.from(JSON.stringify(envelope), 'utf8').toString('base64')
  const total = Math.max(1, Math.ceil(encoded.length / CHUNK_SIZE))
  const id = randomUUID()
  for (let part = 1; part <= total; part += 1) {
    const chunk = JSON.stringify({
      v: 1,
      id,
      part,
      of: total,
      data: encoded.slice((part - 1) * CHUNK_SIZE, part * CHUNK_SIZE),
    })
    const response = await fetch(NTFY_ORIGIN, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ topic, message: chunk, priority: 3 }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) throw new Error(`ntfy publish failed: HTTP ${response.status}`)
  }
  return { id, total, encoded }
}

async function waitRelay(host, timeoutMs = WAIT_MS) {
  const deadline = Date.now() + timeoutMs
  let last = null
  while (Date.now() < deadline) {
    last = await host.run('/collab relay {"action":"get"}')
    if (last.relayMode === 'ntfy' && typeof last.lastSuccessfulPollAt === 'string' && last.lastSuccessfulPollAt !== '') {
      return last
    }
    await sleep(500)
  }
  throw new Error(`relay did not report ntfy success in ${timeoutMs}ms: ${JSON.stringify(last)}`)
}

async function waitPresence(topic, room, devices, timeoutMs = WAIT_MS) {
  const deadline = Date.now() + timeoutMs
  let lastError = ''
  while (Date.now() < deadline) {
    try {
      const envelopes = ntfyEnvelopes(await ntfyEvents(topic))
      const senders = new Set(
        envelopes
          .filter((entry) => entry?.type === 'presence' && entry.room === room)
          .map((entry) => (typeof entry.payload?.device === 'string' ? entry.payload.device : entry.from)),
      )
      if (devices.every((device) => senders.has(device))) return senders
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    await sleep(1000)
  }
  throw new Error(`presence not seen for ${devices.join(', ')} in ${timeoutMs}ms${lastError === '' ? '' : `: ${lastError}`}`)
}

test('live ntfy link: host ntfy fallback + guest join + both presences', { skip: RUN_NTFY ? false : SKIP_REASON, timeout: NETWORK_TIMEOUT_MS }, async () => {
  const udpPort = await freeUdpPort()
  const blocker = await occupyUdpPort(udpPort)
  const host = createPairHost({ pairUdpPort: udpPort, config: { deviceName: 'ntfy-host' } })
  let guest
  let blockerClosed = false
  try {
    // Occupy the UDP port on purpose so pair code takes its real ntfy fallback.
    const codeValue = await host.run('/collab pair {"action":"code"}')
    assert.equal(codeValue.ok, true)
    assert.equal(codeValue.transport, 'ntfy', 'host should fall back to ntfy while UDP is occupied')
    assert.ok(typeof codeValue.code === 'string' && codeValue.code.length > 0)
    const derived = derivePairConfig(codeValue.code)
    const topic = topicFor(derived.room, derived.token)
    await closeUdpPort(blocker)
    blockerClosed = true

    guest = createPairHost({ pairUdpPort: await freeUdpPort(), config: { deviceName: 'ntfy-guest' } })
    const joined = await guest.run(
      `/collab pair ${JSON.stringify({ action: 'join', code: codeValue.code, transport: 'ntfy' })}`,
    )
    assert.equal(joined.ok, true)
    assert.equal(joined.state, 'connected')
    assert.equal(joined.transport, 'ntfy')

    const [hostRelay, guestRelay] = await Promise.all([waitRelay(host), waitRelay(guest)])
    assert.equal(hostRelay.relayMode, 'ntfy')
    assert.equal(guestRelay.relayMode, 'ntfy')
    assert.equal(hostRelay.room, derived.room)
    assert.equal(guestRelay.room, derived.room)
    assert.ok(hostRelay.lastSuccessfulPollAt)
    assert.ok(guestRelay.lastSuccessfulPollAt)

    const senders = await waitPresence(topic, derived.room, ['ntfy-host', 'ntfy-guest'])
    assert.ok(senders.has('ntfy-host'))
    assert.ok(senders.has('ntfy-guest'))
  } finally {
    if (!blockerClosed) await closeUdpPort(blocker)
    if (guest !== undefined) {
      await guest.run('/collab pair {"action":"unpair"}').catch(() => undefined)
      await guest.dispose()
    }
    await host.run('/collab pair {"action":"unpair"}').catch(() => undefined)
    await host.dispose()
  }
})

test('live ntfy chunking: >2400-char presence payload reassembles', { skip: RUN_NTFY ? false : SKIP_REASON, timeout: NETWORK_TIMEOUT_MS }, async () => {
  const room = `ntfy-chunk-${randomUUID().slice(0, 8)}`
  const token = randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', '')
  const topic = topicFor(room, token)
  const aliases = Array.from({ length: 50 }, (_, index) => ({
    alias: `worker-${String(index).padStart(2, '0')}-${'a'.repeat(40)}`,
    label: `Worker ${index}`,
  }))
  const envelope = {
    room,
    from: 'chunk-source',
    to: '*',
    type: 'presence',
    payload: { device: 'chunk-source', aliases, note: 'z'.repeat(3000), at: Date.now() },
    at: Date.now(),
  }

  const published = await publishChunked(topic, envelope)
  assert.ok(published.encoded.length > CHUNK_SIZE, 'fixture must exceed one chunk')
  assert.ok(published.total >= 2, `expected at least two chunks, got ${published.total}`)

  const deadline = Date.now() + WAIT_MS
  let reconstructed = null
  let lastError = ''
  while (Date.now() < deadline) {
    try {
      for (const candidate of ntfyEnvelopes(await ntfyEvents(topic))) {
        if (candidate?.room === room && candidate?.from === 'chunk-source') {
          reconstructed = candidate
          break
        }
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
    if (reconstructed !== null) break
    await sleep(1000)
  }
  assert.notEqual(reconstructed, null, `chunked envelope was not reassembled${lastError === '' ? '' : `: ${lastError}`}`)
  assert.deepEqual(reconstructed, envelope)
})
