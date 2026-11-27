// Start a real hub.js child process for tests.
//
// Kept dependency-free: only node:child_process / node:net / global fetch.

import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const HUB_PATH = fileURLToPath(new URL('../../hub.js', import.meta.url))
const CLOCK_PATH = pathToFileURL(fileURLToPath(new URL('../fixtures/clock.mjs', import.meta.url))).href

/** Reserve an ephemeral TCP port, then release it for the hub. */
export async function freePort() {
  return await new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : undefined
      server.close(() => {
        if (port === undefined) reject(new Error('could not allocate a TCP port'))
        else resolve(port)
      })
    })
  })
}

async function waitForHealth(base, child, stderrText, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`hub exited early (code ${child.exitCode}): ${stderrText()}`)
    }
    try {
      const response = await fetch(`${base}/v1/health`, { signal: AbortSignal.timeout(500) })
      if (response.ok) return await response.json()
    } catch {
      // not ready yet
    }
    await delay(50)
  }
  throw new Error(`hub did not become healthy at ${base}: ${stderrText()}`)
}

/** Wait until a stopped hub no longer accepts connections. */
export async function waitForDown(base, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      await fetch(`${base}/v1/health`, { signal: AbortSignal.timeout(200) })
    } catch {
      return
    }
    await delay(50)
  }
  throw new Error(`hub still answering at ${base}`)
}

/**
 * Spawn hub.js.
 *
 * options:
 *   port?: number           reuse a port (e.g. restart tests)
 *   token?: string
 *   clockFile?: string      install test/fixtures/clock.mjs and drive Date.now
 */
export async function startHub(options = {}) {
  const port = options.port ?? (await freePort())
  const token = options.token ?? `test-token-${port}-${Math.random().toString(16).slice(2)}`
  const base = `http://127.0.0.1:${port}`
  const args = []
  if (options.clockFile !== undefined) args.push('--import', CLOCK_PATH)
  args.push(HUB_PATH, '--port', String(port), '--token', token, '--host', '127.0.0.1')

  const env = { ...process.env }
  if (options.clockFile !== undefined) env.COLLAB_TEST_CLOCK_FILE = options.clockFile

  const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], env })
  let stdoutText = ''
  let stderrText = ''
  child.stdout.on('data', (chunk) => { stdoutText += String(chunk) })
  child.stderr.on('data', (chunk) => { stderrText += String(chunk) })

  const authHeaders = { authorization: `Bearer ${token}` }

  async function request(path, requestOptions = {}) {
    const { auth = true, headers, ...init } = requestOptions
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        ...(auth ? authHeaders : {}),
        ...(headers ?? {}),
      },
      signal: AbortSignal.timeout(8000),
    })
    let body = null
    try {
      body = await response.json()
    } catch {
      // keep null
    }
    return { status: response.status, body }
  }

  async function stop() {
    if (child.exitCode !== null) return
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill()
    await Promise.race([exited, delay(2500)])
    if (child.exitCode === null) {
      child.kill('SIGKILL')
      await Promise.race([exited, delay(1000)])
    }
  }

  await waitForHealth(base, child, () => stderrText)

  return {
    base,
    port,
    token,
    child,
    request,
    stop,
    waitForDown: () => waitForDown(base),
    stdout: () => stdoutText,
    stderr: () => stderrText,
    health: () => request('/v1/health', { auth: false }),
    head: (room) => request(`/v1/head?room=${encodeURIComponent(room)}`),
    poll: ({ room, device = 'devA', since = 0 }) => request(
      `/v1/poll?room=${encodeURIComponent(room)}&device=${encodeURIComponent(device)}&since=${since}`,
    ),
    send: (message) => request('/v1/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(message),
    }),
  }
}
