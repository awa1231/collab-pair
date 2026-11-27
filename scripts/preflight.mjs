#!/usr/bin/env node
// Local release preflight: one command, ordered checks, one exit code.
//
// Run from A (D:\deepseek\collab-pair) or C (the GitHub repo checkout):
//   node scripts/preflight.mjs      (or: npm run preflight)
//
// The first four stages are single-tree and also run in CI. The last stage
// (sync --check) is cross-tree: it needs the sibling publish/ tree, so on a
// clean checkout it prints an explicit SKIP instead of failing.
//
// Exit code: 0 all required checks pass (cross-tree sync may be skipped),
//            1 any required check failed.

import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..') // A tree or C repo root

const results = []
const started = Date.now()

function record(label, status, durationMs, note = '') {
  results.push({ label, status, durationMs, note })
  const verdict = status === 0 ? 'PASS' : status === 'skip' ? 'SKIP' : 'FAIL'
  console.log(`[${results.length}/5] ${label} ... ${verdict} (${(durationMs / 1000).toFixed(1)}s)${note === '' ? '' : ` — ${note}`}`)
}

function runNode(label, args, options = {}) {
  const begin = Date.now()
  const result = spawnSync(process.execPath, args, {
    cwd: options.cwd ?? root,
    stdio: 'inherit',
    env: { ...process.env, ...(options.env ?? {}) },
  })
  const status = result.error === undefined && result.status === 0 ? 0 : 1
  if (result.error !== undefined) console.error(`preflight: ${label}: ${String(result.error)}`)
  record(label, status, Date.now() - begin)
  return status
}

// 1) node --check index.js / client.js / hub.js
function syntaxCheck() {
  const begin = Date.now()
  let status = 0
  for (const file of ['index.js', 'client.js', 'hub.js']) {
    const result = spawnSync(process.execPath, ['--check', join(root, file)], { stdio: 'inherit' })
    if (result.error !== undefined || result.status !== 0) {
      status = 1
      console.error(`preflight: syntax check failed for ${file}`)
    }
  }
  record('syntax check (index.js, client.js, hub.js)', status, Date.now() - begin)
  return status
}

// 2) node --test --test-force-exit test/
function tests() {
  return runNode('node --test test/', ['--test', '--test-force-exit', 'test/'])
}

// 3) version single source
function version() {
  return runNode('check-version (A/B/C + ENGINE + CHANGELOG + tgz)', ['scripts/check-version.mjs'])
}

// 4) package manifest
function pack() {
  return runNode('check-pack (10 content files + package.json)', ['scripts/check-pack.mjs'])
}

// 5) cross-tree sync --check (local only)
function syncCheck() {
  const candidates = [
    process.env.COLLAB_SYNC_SCRIPT,
    join(here, '..', '..', 'publish', 'sync.mjs'), // A/scripts -> D:\deepseek\publish
    join(here, '..', '..', '..', 'publish', 'sync.mjs'), // C/scripts -> D:\deepseek\publish
  ].filter((candidate) => typeof candidate === 'string' && candidate !== '')
  const syncPath = candidates.find((candidate) => existsSync(candidate))
  if (syncPath === undefined) {
    record('sync --check (cross-tree)', 'skip', 0, 'publish/sync.mjs not found: local-only, see PUBLISH.md')
    return 'skip'
  }
  return runNode('sync --check (cross-tree)', [syncPath, '--check'])
}

const stages = [syntaxCheck, tests, version, pack, syncCheck]
let failed = 0
for (const stage of stages) {
  const status = stage()
  if (status !== 0 && status !== 'skip') failed += 1
}

const skipped = results.filter((entry) => entry.status === 'skip').length
const passed = results.filter((entry) => entry.status === 0).length
const elapsed = ((Date.now() - started) / 1000).toFixed(1)
console.log('')
console.log(`preflight: ${passed} passed, ${skipped} skipped, ${failed} failed (${elapsed}s)`)
if (failed > 0) {
  console.error('preflight: FAIL — fix the failed stage(s) before release')
  process.exit(1)
}
console.log('preflight: OK')
