// Build a real plugin instance on the fake ctx and expose `/collab` parsing.
//
// Pairing commands are host-side (config/storage), so the fake ctx only needs
// the assembly surface plus a quiet config editor; no DSH runtime is involved.

import { apply } from '../../index.js'
import { createFakeCtx } from './fake-ctx.mjs'

export function createPairHost({ pairUdpPort, sessionId = 'session-pair', config = {} } = {}) {
  const fake = createFakeCtx({ storage: 'none' })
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
    apply(fake.ctx, { ...config, ...(pairUdpPort === undefined ? {} : { pairUdpPort }) })
  } finally {
    globalThis.setTimeout = realSetTimeout
    globalThis.setInterval = realSetInterval
  }

  const command = fake.commands.find((candidate) => candidate.name === 'collab')
  if (command === undefined) throw new Error('test harness: /collab command was not registered')

  async function run(rawInput) {
    // The /collab command handler receives the body after the command name,
    // exactly like the real client's runCommand() path.
    const input = String(rawInput).replace(/^\/collab\s+/, '')
    const result = await command.handler({ rawInput: input, agent: { id: sessionId } })
    if (result === null || typeof result !== 'object' || result.kind !== 'success') {
      throw new Error(`${rawInput} failed: ${result?.text ?? '(no result)'}`)
    }
    return JSON.parse(result.text)
  }

  return { fake, run, dispose: () => fake.dispose() }
}

/** Allocate one free UDP port for the discovery socket. */
export function freeUdpPort() {
  return new Promise((resolve, reject) => {
    // Imported lazily so the helper stays a test-only module.
    import('node:dgram').then(({ createSocket }) => {
      const socket = createSocket('udp4')
      socket.once('error', reject)
      socket.bind(0, '127.0.0.1', () => {
        const address = socket.address()
        const port = typeof address === 'object' && address !== null ? address.port : undefined
        socket.close(() => {
          if (port === undefined) reject(new Error('could not allocate a UDP port'))
          else resolve(port)
        })
      })
    }, reject)
  })
}
