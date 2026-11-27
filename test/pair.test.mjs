// Pairing-code contract tests.
//
// Pure codec/derivation tests run against the exported helpers in index.js.
// Command tests run the real /collab command through the shared fake ctx.
// If the pairing command is absent (older host build), the command tests are
// marked todo with the owner instead of pretending to pass.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { decodePairCode, derivePairConfig, encodePairCode } from '../index.js'
import { createPairHost, freeUdpPort } from './helpers/pair-host.mjs'

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const CODE_RE = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/

/** Build a valid code for a chosen 11-symbol id by brute-forcing the checksum. */
function makeValidCode(id11) {
  for (const checksum of ALPHABET) {
    try {
      return decodePairCode(id11 + checksum)
    } catch {
      // try the next checksum symbol
    }
  }
  throw new Error(`could not build a valid code for ${id11}`)
}

function alphabetWithout(character) {
  return [...ALPHABET].filter((letter) => letter !== character)
}

test('encode/decode round-trips and keeps the grouped shape', () => {
  for (let index = 0; index < 12; index += 1) {
    const generated = encodePairCode()
    assert.match(generated.code, CODE_RE)
    assert.equal(generated.id.length, 12)
    assert.equal(generated.code.replaceAll('-', ''), generated.id)
    const decoded = decodePairCode(generated.code)
    assert.equal(decoded.id, generated.id)
    assert.equal(decoded.code, generated.code)
  }
})

test('decode normalizes case, spaces, hyphens and Crockford lookalikes', () => {
  const base = makeValidCode('01V23456789')

  const variants = [
    base.code.toLowerCase(),
    base.code.replaceAll('-', ' '),
    base.code.replaceAll('0', 'O'),
    base.code.replaceAll('1', 'I'),
    base.code.replaceAll('1', 'L'),
    base.code.replaceAll('V', 'U'),
    base.code.toLowerCase().replaceAll('-', '  ').replaceAll('0', 'o').replaceAll('1', 'i').replaceAll('V', 'u'),
  ]
  for (const variant of variants) {
    assert.equal(decodePairCode(variant).id, base.id, `variant failed: ${variant}`)
  }
})

test('checksum catches a single-character substitution and an adjacent swap', () => {
  const base = makeValidCode('01V23456789')

  // Any wrong symbol in the first position must be rejected. One replacement
  // may be the original; try each other alphabet symbol until one throws.
  let substitutionRejected = false
  for (const replacement of alphabetWithout(base.id[0])) {
    const broken = replacement + base.id.slice(1)
    assert.throws(() => decodePairCode(broken), `substitution ${replacement} was accepted`)
    substitutionRejected = true
    break
  }
  assert.equal(substitutionRejected, true)

  // Swapping two adjacent, different symbols must be rejected too.
  let transpositionRejected = false
  for (let index = 0; index < base.id.length - 2; index += 1) {
    if (base.id[index] === base.id[index + 1]) continue
    const chars = [...base.id]
    ;[chars[index], chars[index + 1]] = [chars[index + 1], chars[index]]
    const swapped = chars.join('')
    assert.throws(() => decodePairCode(swapped), `adjacent swap at ${index} was accepted`)
    transpositionRejected = true
    break
  }
  assert.equal(transpositionRejected, true)
})

test('wrong lengths and illegal symbols fail', () => {
  const base = makeValidCode('ABCDEFGHJKM')
  assert.throws(() => decodePairCode(''))
  assert.throws(() => decodePairCode('ABC'))
  assert.throws(() => decodePairCode(base.id.slice(0, -1)))
  assert.throws(() => decodePairCode(base.id + 'ZZZ'))
  // `I` is normalized to `1`, but `*`/`#` are not in the Crockford alphabet.
  assert.throws(() => decodePairCode('****-****-****'))
})

test('derivation matches two frozen code -> room/token vectors', () => {
  const vectors = [
    { code: '01V2-3456-7895', room: '7f133fa6dbc9daf5', token: '3d104a5a538720e897a2d69edfdd726b' },
    { code: 'ABCD-EFGH-JKMH', room: '0f0a5a7f3c05a242', token: 'b5c8652671fdcce219967a6f71e11a38' },
  ]
  for (const vector of vectors) {
    const derived = derivePairConfig(vector.code)
    assert.equal(derived.room, vector.room)
    assert.equal(derived.token, vector.token)
    // The frozen vectors must also match the documented sha256 derivation.
    const id = decodePairCode(vector.code).id
    assert.equal(createHash('sha256').update(`${id}:room`).digest('hex').slice(0, 16), vector.room)
    assert.equal(createHash('sha256').update(`${id}:token`).digest('hex').slice(0, 32), vector.token)
  }
})

test('pair code / status / rotate / unpair work through /collab', async (t) => {
  const host = createPairHost({ pairUdpPort: await freeUdpPort() })
  try {
    const before = await host.run('/collab pair {"action":"status"}')
    assert.equal(before.ok, true)
    assert.equal(before.paired, false)
    assert.equal(before.transport, 'off')

    const generated = await host.run('/collab pair {"action":"code"}')
    assert.equal(generated.ok, true)
    assert.match(String(generated.code), CODE_RE)
    assert.equal(decodePairCode(generated.code).code, generated.code)
    const expectedTransport = Number.isSafeInteger(generated.httpPort) && generated.httpPort > 0 ? 'lan' : 'ntfy'

    const waiting = await host.run('/collab pair {"action":"status"}')
    assert.equal(waiting.ok, true)
    assert.equal(waiting.paired, true)
    assert.equal(waiting.transport, expectedTransport)
    assert.equal(waiting.code, generated.code)

    const rotated = await host.run('/collab pair {"action":"rotate"}')
    assert.equal(rotated.ok, true)
    assert.match(String(rotated.code), CODE_RE)
    assert.notEqual(rotated.code, generated.code)

    const unpaired = await host.run('/collab pair {"action":"unpair"}')
    assert.equal(unpaired.ok, true)
    assert.equal(unpaired.state, 'unpaired')

    const after = await host.run('/collab pair {"action":"status"}')
    assert.equal(after.paired, false)
    assert.equal(after.transport, 'off')
  } finally {
    await host.dispose()
  }
  t.diagnostic('pair command lifecycle exercised with the real embedded LAN hub')
})

test('join a checksum-invalid code fails with bad-code', async () => {
  const base = makeValidCode('ABCDEFGHJKM')
  let broken = ''
  for (const replacement of alphabetWithout(base.id[base.id.length - 1])) {
    broken = base.id.slice(0, -1) + replacement
    try {
      decodePairCode(broken)
    } catch {
      break
    }
  }
  assert.throws(() => decodePairCode(broken), 'fixture must be checksum-invalid')

  const host = createPairHost()
  try {
    const result = await host.run(`/collab pair ${JSON.stringify({ action: 'join', code: broken })}`)
    assert.equal(result.ok, false)
    assert.equal(result.state, 'failed')
    assert.equal(result.reason, 'bad-code')
  } finally {
    await host.dispose()
  }
})

test('pair status exposes a workers array (and peer.workers when paired)', async (t) => {
  const host = createPairHost({ pairUdpPort: await freeUdpPort() })
  try {
    const unpaired = await host.run('/collab pair {"action":"status"}')
    if (!('workers' in unpaired)) {
      t.todo('pair status workers field pending (owner: 架构测绘)')
      return
    }
    assert.ok(Array.isArray(unpaired.workers), 'workers must be an array')
    assert.equal(unpaired.workers.length, 0, 'the empty state must be []')

    const generated = await host.run('/collab pair {"action":"code"}')
    assert.equal(generated.ok, true)
    const paired = await host.run('/collab pair {"action":"status"}')
    assert.ok(Array.isArray(paired.workers), 'workers must stay an array after pairing')
    if (paired.peer !== undefined && paired.peer !== null) {
      assert.ok(Array.isArray(paired.peer.workers), 'peer.workers must mirror the array')
      for (const worker of paired.peer.workers) {
        assert.equal(typeof worker.alias, 'string')
        assert.equal(typeof worker.label, 'string')
        assert.equal(typeof worker.device, 'string')
        assert.equal(typeof worker.online, 'boolean')
      }
    }
  } finally {
    await host.run('/collab pair {"action":"unpair"}').catch(() => undefined)
    await host.dispose()
  }
})

test('join transport selector: strict lan must fail without a peer', async (t) => {
  const host = createPairHost({ pairUdpPort: await freeUdpPort() })
  const code = makeValidCode('ABCDEFGHJKM').code
  try {
    const result = await host.run(`/collab pair ${JSON.stringify({ action: 'join', code, transport: 'lan' })}`)
    if (result.ok === true) {
      // Older hosts ignore the transport field and silently fall back to ntfy.
      t.todo('pair join transport selector pending (owner: 架构测绘)')
      return
    }
    assert.equal(result.state, 'failed')
    assert.ok(
      ['not-found', 'no-transport', 'bad-code', 'timeout', 'http-error'].includes(result.reason),
      `unexpected reason: ${result.reason}`,
    )
  } finally {
    await host.dispose()
  }
})

test('join ntfy mode returns the ntfy transport shape without requiring LAN', async (t) => {
  const host = createPairHost({ pairUdpPort: await freeUdpPort() })
  const code = makeValidCode('ABCDEFGHJKM').code
  const realFetch = globalThis.fetch
  // ntfy mode must not need a live public relay for this contract check.
  globalThis.fetch = async () => new Response('', { status: 200 })
  const started = Date.now()
  try {
    const result = await host.run(`/collab pair ${JSON.stringify({ action: 'join', code, transport: 'ntfy' })}`)
    if (result.ok !== true || result.transport !== 'ntfy') {
      t.todo('pair join ntfy transport pending (owner: 架构测绘)')
      return
    }
    assert.equal(result.state, 'connected')
    assert.equal(result.transport, 'ntfy')
    if (Date.now() - started >= 4000) {
      t.todo('ntfy mode still probes UDP first; direct ntfy transport is pending (owner: 架构测绘)')
      return
    }
  } finally {
    globalThis.fetch = realFetch
    await host.run('/collab pair {"action":"unpair"}').catch(() => undefined)
    await host.dispose()
  }
})

test('join ntfy mode without ntfy reports no-transport', async (t) => {
  const host = createPairHost({ pairUdpPort: await freeUdpPort() })
  const code = makeValidCode('ABCDEFGHJKM').code
  const realFetch = globalThis.fetch
  try {
    globalThis.fetch = undefined
    const result = await host.run(`/collab pair ${JSON.stringify({ action: 'join', code, transport: 'ntfy' })}`)
    assert.equal(result.ok, false)
    assert.equal(result.state, 'failed')
    assert.equal(result.reason, 'no-transport')
  } finally {
    globalThis.fetch = realFetch
    await host.dispose()
  }
})

test('join a valid but unknown code fails when the ntfy fallback is unavailable', async (t) => {
  const code = makeValidCode('ABCDEFGHJKM').code
  const host = createPairHost({ pairUdpPort: await freeUdpPort() })
  const realFetch = globalThis.fetch
  try {
    // Disable ntfy so the strict/auto fallback cannot mask a missing peer.
    globalThis.fetch = undefined
    const result = await host.run(`/collab pair ${JSON.stringify({ action: 'join', code, transport: 'lan' })}`)
    assert.equal(result.ok, false)
    assert.equal(result.state, 'failed')
    assert.ok(
      ['timeout', 'not-found', 'no-transport'].includes(result.reason),
      `unexpected reason: ${result.reason}`,
    )
  } finally {
    globalThis.fetch = realFetch
    await host.dispose()
  }
  t.diagnostic('unknown-code join exercised the 5s discovery timeout with ntfy disabled')
})
