// skills/install-skill.mjs tests: run the real CLI against throw-away
// destinations, plus a temp HOME/cwd so nothing touches the user's real
// ~/.claude or ~/.codex trees.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('../skills/install-skill.mjs', import.meta.url))
const SOURCE_SKILL = fileURLToPath(new URL('../skills/collab-pair/SKILL.md', import.meta.url))
const SOURCE_BODY = readFileSync(SOURCE_SKILL, 'utf8')

function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), prefix))
}

function runInstaller(args, options = {}) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: options.cwd,
    env: options.env ?? process.env,
    encoding: 'utf8',
  })
}

function combined(result) {
  return `${result.stdout ?? ''}${result.stderr ?? ''}`
}

function homeEnv(home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home }
  if (process.platform === 'win32') {
    env.HOMEDRIVE = home.slice(0, 2)
    env.HOMEPATH = home.slice(2)
  }
  return env
}

test('--dest installs collab-pair/SKILL.md with identical content', () => {
  const root = tempDir('collab-install-dest-')
  try {
    const result = runInstaller(['--dest', root])
    assert.equal(result.status, 0, combined(result))
    const installed = join(root, 'collab-pair', 'SKILL.md')
    assert.ok(existsSync(installed), `missing ${installed}`)
    assert.equal(readFileSync(installed, 'utf8'), SOURCE_BODY)
    assert.match(combined(result), /installed/i)
    assert.match(combined(result), /1 installed, 0 skipped, 0 failed/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('repeat install without --force skips; --force overwrites', () => {
  const root = tempDir('collab-install-force-')
  try {
    assert.equal(runInstaller(['--dest', root]).status, 0)
    const installed = join(root, 'collab-pair', 'SKILL.md')
    writeFileSync(installed, 'stale local copy\n')

    const second = runInstaller(['--dest', root])
    assert.equal(second.status, 0, combined(second))
    assert.match(combined(second), /skipped/i)
    assert.match(combined(second), /0 installed, 1 skipped, 0 failed/)
    assert.equal(readFileSync(installed, 'utf8'), 'stale local copy\n', 'a skip must not overwrite')

    const forced = runInstaller(['--dest', root, '--force'])
    assert.equal(forced.status, 0, combined(forced))
    assert.match(combined(forced), /installed/i)
    assert.match(combined(forced), /1 installed, 0 skipped, 0 failed/)
    assert.equal(readFileSync(installed, 'utf8'), SOURCE_BODY)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('--project installs under the temp cwd for both targets', () => {
  const cwd = tempDir('collab-install-project-')
  try {
    const result = runInstaller(['--project', '--target', 'claude,codex'], { cwd })
    assert.equal(result.status, 0, combined(result))
    for (const target of ['.claude', '.codex']) {
      const installed = join(cwd, target, 'skills', 'collab-pair', 'SKILL.md')
      assert.ok(existsSync(installed), `missing ${installed}`)
      assert.equal(readFileSync(installed, 'utf8'), SOURCE_BODY)
    }
    assert.match(combined(result), /2 installed, 0 skipped, 0 failed/)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})

test('--target claude,codex installs under the selected home roots', () => {
  const home = tempDir('collab-install-home-')
  try {
    const result = runInstaller(['--target', 'claude,codex'], { env: homeEnv(home) })
    assert.equal(result.status, 0, combined(result))
    for (const target of ['.claude', '.codex']) {
      const installed = join(home, target, 'skills', 'collab-pair', 'SKILL.md')
      assert.ok(existsSync(installed), `missing ${installed}`)
      assert.equal(readFileSync(installed, 'utf8'), SOURCE_BODY)
    }
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('an unknown target exits 1 without installing anything', () => {
  const root = tempDir('collab-install-unknown-')
  try {
    const result = runInstaller(['--target', 'claude,bogus', '--dest', root])
    assert.equal(result.status, 1, combined(result))
    assert.match(combined(result), /unknown target/i)
    assert.match(combined(result), /bogus/)
    assert.equal(existsSync(join(root, 'collab-pair')), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
