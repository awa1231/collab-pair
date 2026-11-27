// Fast, zero-network tests for the ntfy 429/idle-poll backoff.
//
// globalThis.fetch is replaced with a deterministic fake; the host is the real
// apply() on the shared fake ctx. Each test disposes the host before restoring
// fetch, so no background poll can escape to the real network.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPairHost, freeUdpPort } from './helpers/pair-host.mjs'

const TOKEN = 'a'.repeat(32)
const ROOM = 'ntfy-backoff-room'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function readRelay(host) {
  return host.run('/collab relay {"action":"get"}')
}

async function waitFor(predicate, timeoutMs = 12_000) {
  const deadline = Date.now() + timeoutMs
  let last
  while (Date.now() < deadline) {
    last = await predicate()
    if (last !== undefined && last !== null && last !== false) return last
    await sleep(50)
  }
  throw new Error(`condition not met in ${timeoutMs}ms: ${String(last)}`)
}

function relayConfig(pairUdpPort, ntfyIdlePollMs) {
  return {
    pairUdpPort,
    config: {
      relayMode: 'ntfy',
      hubRoom: ROOM,
      hubToken: TOKEN,
      deviceName: 'backoff-test',
      ...(ntfyIdlePollMs === undefined ? {} : { ntfyIdlePollMs }),
    },
  }
}

function fakePollResponse(status, retryAfter) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name) {
        return String(name).toLowerCase() === 'retry-after' ? (retryAfter ?? null) : null
      },
    },
    async text() {
      return ''
    },
    async json() {
      return {}
    },
  }
}

test('429 backoff: three rate limits then recovery/reset', { timeout: 20_000 }, async () => {
  const calls = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => {
    calls.push(Date.now())
    if (calls.length <= 3) return fakePollResponse(429, '1')
    return fakePollResponse(200)
  }
  const host = createPairHost(relayConfig(await freeUdpPort()))
  try {
    // The loop starts 2s after apply; wait until all three 429s have been seen.
    await waitFor(async () => (calls.length >= 3 ? true : undefined), 10_000)
    const limited = await readRelay(host)
    assert.ok(limited.rateLimitHits >= 3, `rateLimitHits must increase: ${limited.rateLimitHits}`)
    assert.ok(typeof limited.rateLimitedUntil === 'string' && limited.rateLimitedUntil !== '', 'rateLimitedUntil must be set')
    assert.equal(limited.relayMode, 'ntfy')
    // At most three requests may land in the first 2s; no tight retry loop.
    const first = calls[0]
    const inWindow = calls.filter((at) => at - first <= 2000).length
    assert.ok(inWindow <= 3, `request density too high: ${inWindow} in 2s`)

    const recovered = await waitFor(async () => {
      const relay = await readRelay(host)
      return relay.connected === true ? relay : undefined
    }, 10_000)
    assert.equal(recovered.consecutiveFailures, 0)
    assert.equal(recovered.rateLimitedUntil, null)
    assert.ok(recovered.rateLimitHits >= 3)
  } finally {
    await host.dispose()
    globalThis.fetch = realFetch
  }
})

test('idle polling follows ntfyIdlePollMs (±50%)', { timeout: 20_000 }, async () => {
  const calls = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => {
    calls.push(Date.now())
    return fakePollResponse(200)
  }
  const host = createPairHost(relayConfig(await freeUdpPort(), 2000))
  try {
    await waitFor(async () => (calls.length >= 3 ? true : undefined), 12_000)
    // The first empty poll uses the short burst delay; the next one is the idle interval.
    const gap = calls[2] - calls[1]
    assert.ok(gap >= 1000 && gap <= 3000, `idle gap must be ~2000ms, got ${gap}ms`)
    const relay = await readRelay(host)
    assert.equal(relay.pollIntervalMs, 2000)
    assert.equal(relay.relayMode, 'ntfy')
  } finally {
    await host.dispose()
    globalThis.fetch = realFetch
  }
})

test('ntfyIdlePollMs is clamped to 2000..60000', { timeout: 20_000 }, async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => fakePollResponse(200)
  const low = createPairHost(relayConfig(await freeUdpPort(), 100))
  const high = createPairHost(relayConfig(await freeUdpPort(), 999999))
  const defaults = createPairHost(relayConfig(await freeUdpPort()))
  try {
    assert.equal((await readRelay(low)).pollIntervalMs, 2000)
    assert.equal((await readRelay(high)).pollIntervalMs, 60_000)
    assert.equal((await readRelay(defaults)).pollIntervalMs, 10_000)
  } finally {
    await low.dispose()
    await high.dispose()
    await defaults.dispose()
    globalThis.fetch = realFetch
  }
})
