#!/usr/bin/env node
// collab-pair hub: a tiny store-and-forward relay for cross-device collaboration.
//
// One device (or a small VPS) runs this; every DSH that wants to collaborate
// connects out to it. Clients only need outbound HTTP, so a tunnel (cloudflared,
// ngrok, frp, Tailscale) is enough on the hub side; no inbound port on workers.
//
//   node hub.js --port 8787 --token <shared-secret> [--host 0.0.0.0]
//
// Protocol (all JSON, token in `Authorization: Bearer <token>`; protocol 2):
//   POST /v1/send  {room, from, to, type, payload} -> {ok, id}
//   GET  /v1/poll?room=&device=&since=  (long-poll, 15s) -> {ok, cursor, messages, instance, protocol}
//   GET  /v1/head?room=                 -> {ok, cursor, instance, protocol}
//   GET  /v1/health                     -> {ok, service, protocol, instance}
// `instance` changes whenever the hub process restarts; clients with a cursor from
// another instance must discard it and re-align against /v1/head.
//
// Messages live in memory only, for 15 minutes / 1000 per room. That is enough
// for dispatch/report round trips; it is deliberately not a durable queue.

import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { networkInterfaces } from 'node:os'
import { createServer } from 'node:http'

const args = new Map()
for (let index = 2; index < process.argv.length; index++) {
  const arg = process.argv[index]
  if (!arg.startsWith('--')) continue
  const key = arg.slice(2)
  const next = process.argv[index + 1]
  if (next === undefined || next.startsWith('--')) args.set(key, 'true')
  else {
    args.set(key, next)
    index++
  }
}

function usageError(message) {
  console.error(`collab-pair hub: ${message}`)
  console.error('Usage: node hub.js [--port <0-65535>] [--host <addr>] [--token <secret>]')
  console.error('  --port    listening port, default 8787; 0 picks a free port (env PORT)')
  console.error('  --host    bind address, default 127.0.0.1; use 0.0.0.0 to accept LAN connections')
  console.error('  --token   shared secret, at least 8 characters (env COLLAB_HUB_TOKEN)')
  process.exit(1)
}

const portValue = args.get('port') ?? process.env.PORT ?? 8787
const port = Number(portValue)
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  usageError(`invalid --port ${JSON.stringify(String(portValue))}: expected an integer 0-65535 (0 = ephemeral)`)
}

const host = args.get('host') ?? '127.0.0.1'
if (typeof host !== 'string' || host.trim() === '' || host === 'true') {
  usageError('invalid --host: expected a bind address')
}

const suppliedToken = args.get('token') ?? process.env.COLLAB_HUB_TOKEN
if (suppliedToken === undefined) {
  usageError('missing --token: provide a non-empty shared secret of at least 8 characters')
}
const token = String(suppliedToken)
if (token.trim() === '' || token === 'true' || token.length < 8) {
  usageError('invalid --token: provide a non-empty shared secret of at least 8 characters (not "true")')
}
const tokenHash = createHash('sha256').update(token).digest()
const tokenFingerprint = tokenHash.toString('hex').slice(0, 8)
const instance = randomBytes(8).toString('hex')
const PROTOCOL = 2
const TTL_MS = 15 * 60 * 1000
const MAX_MESSAGES = 1000
const MAX_BODY = 256 * 1024
const ROOM_MAX_BYTES = 4 * 1024 * 1024
const ROOM_CURSOR_CACHE_MAX = 1024
const RATE_LIMIT_PER_MINUTE = 120
const RATE_BUCKET_MAX = 512
const TRACE_ROOMS = process.env.COLLAB_HUB_TRACE === '1'

const rooms = new Map()
const waiters = new Map()
const rateBuckets = new Map()
// A tiny tombstone for rooms removed by cleanup: it keeps message ids monotonic
// within one hub process without keeping the full (empty) room state. A hub
// restart still resets every cursor to 0, which the client detects via instance.
const roomCursors = new Map()

function messageBytes(message) {
  return Buffer.byteLength(JSON.stringify(message))
}

function stateOf(room) {
  let state = rooms.get(room)
  if (state === undefined) {
    state = { messages: [], nextId: roomCursors.get(room) ?? 0, bytes: 0, byteWarned: false }
    rooms.set(room, state)
  }
  return state
}

function prune(state) {
  const cutoff = Date.now() - TTL_MS
  while (state.messages.length > 0 && (state.messages[0].at < cutoff || state.messages.length > MAX_MESSAGES)) {
    const dropped = state.messages.shift()
    state.bytes = Math.max(0, (state.bytes ?? 0) - messageBytes(dropped))
  }
}

/** Drop the oldest messages until the per-room byte budget is met. */
function enforceRoomBytes(state, room) {
  while (state.bytes > ROOM_MAX_BYTES && state.messages.length > 0) {
    const dropped = state.messages.shift()
    state.bytes = Math.max(0, state.bytes - messageBytes(dropped))
    if (!state.byteWarned) {
      state.byteWarned = true
      console.warn(`collab-pair hub: room ${room} exceeded ${ROOM_MAX_BYTES} bytes; dropping oldest messages`)
    }
  }
}

/** Drop a room once it has no messages and nobody is waiting on it. */
function cleanupRoom(room) {
  const waiting = waiters.get(room)
  if (waiting !== undefined && waiting.size === 0) waiters.delete(room)
  const state = rooms.get(room)
  if (state === undefined) return
  if (state.messages.length > 0 || waiters.has(room)) return
  rooms.delete(room)
  if (state.nextId > 0) {
    roomCursors.delete(room)
    roomCursors.set(room, state.nextId)
    if (roomCursors.size > ROOM_CURSOR_CACHE_MAX) {
      const oldest = roomCursors.keys().next().value
      if (oldest !== undefined) roomCursors.delete(oldest)
    }
  }
  if (TRACE_ROOMS) console.log(`collab-pair hub trace: cleaned empty room ${room}`)
}

/** One request costs one token; the bucket refills at 120 requests/minute. */
function takeRateToken(key) {
  const now = Date.now()
  let bucket = rateBuckets.get(key)
  if (bucket === undefined) {
    bucket = { tokens: RATE_LIMIT_PER_MINUTE, updatedAt: now }
    rateBuckets.set(key, bucket)
  }
  bucket.tokens = Math.min(RATE_LIMIT_PER_MINUTE, bucket.tokens + (now - bucket.updatedAt) * (RATE_LIMIT_PER_MINUTE / 60000))
  bucket.updatedAt = now
  if (bucket.tokens < 1) return false
  bucket.tokens -= 1
  if (rateBuckets.size > RATE_BUCKET_MAX) {
    for (const [candidate, value] of rateBuckets) {
      if (now - value.updatedAt > 10 * 60 * 1000) rateBuckets.delete(candidate)
    }
  }
  return true
}

function clientKey(request) {
  return request.socket?.remoteAddress ?? 'unknown'
}

function notify(room) {
  const set = waiters.get(room)
  if (set === undefined) return
  for (const resolve of [...set]) resolve()
}

function waitForMessage(room, timeoutMs) {
  return new Promise((resolve) => {
    let set = waiters.get(room)
    if (set === undefined) {
      set = new Set()
      waiters.set(room, set)
    }
    const done = () => {
      clearTimeout(timer)
      set.delete(done)
      resolve()
    }
    const timer = setTimeout(done, timeoutMs)
    set.add(done)
  })
}

function json(response, status, value) {
  const body = JSON.stringify(value)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  })
  response.end(body)
}

function authorized(request) {
  const header = request.headers.authorization ?? ''
  const value = header.startsWith('Bearer ') ? header.slice(7) : ''
  const candidate = createHash('sha256').update(value).digest()
  return candidate.length === tokenHash.length && timingSafeEqual(candidate, tokenHash)
}

function bodyTooLarge() {
  const error = new Error('body too large')
  error.status = 413
  return error
}

async function readJson(request) {
  // Reject from the declared Content-Length before touching the body.
  const declared = Number(request.headers['content-length'])
  if (Number.isFinite(declared) && declared > MAX_BODY) throw bodyTooLarge()
  let size = 0
  const chunks = []
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY) throw bodyTooLarge()
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function roomName(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`)
    if (url.pathname === '/v1/health') {
      // Health is public, not rate-limited, and does not leak room counts.
      json(response, 200, { ok: true, service: 'collab-pair-hub', protocol: PROTOCOL, instance })
      return
    }
    if (!takeRateToken(clientKey(request))) {
      json(response, 429, { ok: false, error: 'rate limited' })
      return
    }
    if (!authorized(request)) {
      json(response, 401, { ok: false, error: 'unauthorized' })
      return
    }
    if (url.pathname === '/v1/head') {
      const room = roomName(url.searchParams.get('room'))
      if (room === undefined) return json(response, 400, { ok: false, error: 'bad room' })
      const state = stateOf(room)
      prune(state)
      cleanupRoom(room)
      json(response, 200, { ok: true, cursor: state.nextId, instance, protocol: PROTOCOL })
      return
    }
    if (url.pathname === '/v1/poll') {
      const room = roomName(url.searchParams.get('room'))
      const device = url.searchParams.get('device') ?? ''
      const since = Number(url.searchParams.get('since') ?? 0)
      if (room === undefined || device === '' || !Number.isFinite(since)) {
        json(response, 400, { ok: false, error: 'bad poll parameters' })
        return
      }
      const state = stateOf(room)
      const deadline = Date.now() + 15000
      for (;;) {
        prune(state)
        const messages = state.messages.filter((message) => message.id > since && (message.to === device || message.to === '*'))
        if (messages.length > 0) {
          json(response, 200, { ok: true, cursor: messages[messages.length - 1].id, messages, instance, protocol: PROTOCOL })
          return
        }
        const remaining = deadline - Date.now()
        if (remaining <= 0) {
          prune(state)
          cleanupRoom(room)
          json(response, 200, { ok: true, cursor: since, messages: [], instance, protocol: PROTOCOL })
          return
        }
        await waitForMessage(room, Math.min(remaining, 15000))
      }
    }
    if (url.pathname === '/v1/send' && request.method === 'POST') {
      const body = await readJson(request)
      const room = roomName(body.room)
      const from = typeof body.from === 'string' ? body.from.trim() : ''
      const to = typeof body.to === 'string' ? body.to.trim() : ''
      const type = typeof body.type === 'string' ? body.type.trim() : ''
      if (room === undefined || from === '' || from.length > 64 || to === '' || to.length > 64 || type === '' || type.length > 32) {
        json(response, 400, { ok: false, error: 'bad message' })
        return
      }
      const state = stateOf(room)
      prune(state)
      state.nextId += 1
      const message = {
        id: state.nextId,
        from,
        to,
        type,
        payload: body.payload ?? null,
        at: Date.now(),
      }
      state.messages.push(message)
      state.bytes = (state.bytes ?? 0) + messageBytes(message)
      prune(state)
      enforceRoomBytes(state, room)
      notify(room)
      cleanupRoom(room)
      json(response, 200, { ok: true, id: message.id, cursor: state.nextId })
      return
    }
    json(response, 404, { ok: false, error: 'not found' })
  } catch (error) {
    // Only the explicit body-limit error becomes 413; every other failure keeps
    // the previous 400 behavior (bad JSON, bad params, oversized headers, ...).
    json(response, error?.status === 413 ? 413 : 400, { ok: false, error: String(error?.message ?? error) })
  }
})

server.listen(port, host, () => {
  const bound = server.address()
  const actualPort = bound !== null && typeof bound === 'object' ? bound.port : port
  // Stable, parseable line for the plugin's embedded-hub spawner (`--port 0`).
  console.log(`listening on http://${host}:${actualPort}`)
  console.log(`collab-pair hub listening on http://${host}:${actualPort} (instance ${instance}, protocol ${PROTOCOL})`)
  if (args.get('host') === '0.0.0.0') {
    const lan = Object.values(networkInterfaces()).flat()
      .filter((entry) => entry !== undefined && entry.family === 'IPv4' && entry.internal !== true)
      .map((entry) => `http://${entry.address}:${actualPort}`)
    if (lan.length > 0) console.log(`LAN addresses: ${lan.join('  ')}`)
  } else {
    console.log('bound to a local address: only this machine can connect; use --host 0.0.0.0 for a LAN address, or an HTTPS tunnel for other devices')
  }
  console.log(`token fingerprint (sha256 first 8): ${tokenFingerprint}`)
  console.log('put the hub behind HTTPS before using it across untrusted networks')
})
