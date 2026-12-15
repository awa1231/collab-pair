// sync.mjs tests: run the real CLI against throw-away source/target trees.

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const SYNC_PATH = [
  process.env.COLLAB_SYNC_SCRIPT,
  fileURLToPath(new URL('../../publish/sync.mjs', import.meta.url)), // A tree layout
  fileURLToPath(new URL('../../../publish/sync.mjs', import.meta.url)), // C repo layout
].filter((candidate) => typeof candidate === 'string' && candidate !== '').find((candidate) => existsSync(candidate))

// GitHub Actions has no sibling publish/ tree, so this whole suite is
// cross-tree/local-only. Skip it by name instead of failing with a fake path;
// everything single-tree is still covered by hub/plugin/version tests.
describe('sync.mjs (cross-tree, local only)', {
  skip: SYNC_PATH === undefined ? 'publish/sync.mjs is not part of this checkout; run locally' : false,
}, () => {

const PACKAGE_FILES = [
  'index.js',
  'client.js',
  'hub.js',
  'cordis.patch.yml',
  'locale/*.json',
  'icon.svg',
  'viewer.html',
  'README.md',
  'LICENSE',
  'CHANGELOG.md',
  'skills',
]

const SOURCE_PACKAGE = {
  name: 'collab-pair',
  version: '9.9.9',
  private: true,
  type: 'module',
  description: 'fixture description',
  license: 'MIT',
  author: 'fixture author',
  repository: { type: 'git', url: 'git+https://example.test/x.git' },
  homepage: 'https://example.test/x#readme',
  bugs: { url: 'https://example.test/x/issues' },
  keywords: ['dsh', 'fixture'],
  exports: { '.': './index.js' },
  files: [...PACKAGE_FILES],
  engines: { node: '>=20', dsh: '>=0.2.2-rc.1' },
  dsh: { bundle: { patch: './cordis.patch.yml' } },
}

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'collab-sync-'))
  const sourceDir = join(root, 'collab-pair')
  const targetDir = join(root, 'publish', 'collab-pair')
  mkdirSync(sourceDir, { recursive: true })
  const writeSource = (relativePath, content) => {
    const file = join(sourceDir, relativePath)
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, content)
  }
  writeSource('package.json', `${JSON.stringify(SOURCE_PACKAGE, null, 2)}\n`)
  writeSource('index.js', 'export const fixture = true\n')
  writeSource('client.js', "const definition = { id: 'collab-pair' }\nexport default definition\n")
  writeSource('cordis.patch.yml', "- id: collab-pair\n  name: 'collab-pair'\n")
  writeSource('hub.js', '// fixture hub\n')
  writeSource('icon.svg', '<svg></svg>\n')
  writeSource('viewer.html', '<!doctype html><title>viewer fixture</title>\n')
  writeSource('locale/en.json', '{}\n')
  writeSource('locale/zh.json', '{}\n')
  writeSource('README.md', '# Fixture\n')
  writeSource('LICENSE', 'MIT\n')
  writeSource('CHANGELOG.md', '# Changelog\n\n## 9.9.9\n\n- fixture\n')
  writeSource('skills/collab-pair/SKILL.md', '---\nname: collab-pair\ndescription: fixture skill\nlicense: MIT\n---\n\n# fixture skill\n')
  writeSource('skills/install-skill.mjs', '// fixture skill installer\n')
  return {
    root,
    sourceDir,
    targetDir,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  }
}

function runSync(fixture, args = []) {
  return spawnSync(process.execPath, [SYNC_PATH, ...args], {
    cwd: fixture.root,
    env: {
      ...process.env,
      COLLAB_SYNC_SOURCE: fixture.sourceDir,
      COLLAB_SYNC_TARGET: fixture.targetDir,
    },
    encoding: 'utf8',
  })
}

function combined(result) {
  return `${result.stdout ?? ''}${result.stderr ?? ''}`
}

function treeHash(directory) {
  const hashes = []
  function walk(current) {
    for (const name of readdirSync(current).sort()) {
      const full = join(current, name)
      const info = statSync(full)
      if (info.isDirectory()) walk(full)
      else hashes.push(`${relative(directory, full).replaceAll('\\', '/')}:${createHash('sha256').update(readFileSync(full)).digest('hex')}`)
    }
  }
  walk(directory)
  return createHash('sha256').update(hashes.join('\n')).digest('hex')
}

test('sync copies the payload, rewrites ids and generates package.json', () => {
  const fixture = makeFixture()
  try {
    const result = runSync(fixture)
    assert.equal(result.status, 0, combined(result))
    for (const relativePath of ['index.js', 'client.js', 'hub.js', 'cordis.patch.yml', 'icon.svg', 'viewer.html', 'locale/en.json', 'locale/zh.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'skills/collab-pair/SKILL.md', 'skills/install-skill.mjs', 'package.json']) {
      assert.ok(existsSync(join(fixture.targetDir, relativePath)), `missing ${relativePath}`)
    }
    for (const relativePath of ['skills/collab-pair/SKILL.md', 'skills/install-skill.mjs']) {
      assert.equal(
        readFileSync(join(fixture.targetDir, relativePath), 'utf8'),
        readFileSync(join(fixture.sourceDir, relativePath), 'utf8'),
        `${relativePath} must be copied verbatim, preserving its directory`,
      )
    }

    const client = readFileSync(join(fixture.targetDir, 'client.js'), 'utf8')
    assert.match(client, /id: 'collab-pair'/)
    const patch = readFileSync(join(fixture.targetDir, 'cordis.patch.yml'), 'utf8')
    assert.match(patch, /name: 'collab-pair'/)

    const pkg = JSON.parse(readFileSync(join(fixture.targetDir, 'package.json'), 'utf8'))
    assert.equal(pkg.name, 'collab-pair')
    assert.equal(pkg.version, '9.9.9')
    assert.equal(pkg.private, undefined)
    assert.equal(pkg.scripts, undefined)
    assert.deepEqual(pkg.files, PACKAGE_FILES)
    assert.deepEqual(pkg.engines, { node: '>=20', dsh: '>=0.2.2-rc.1' })
    assert.equal(pkg.description, SOURCE_PACKAGE.description)
    assert.equal(pkg.homepage, SOURCE_PACKAGE.homepage)
    assert.match(combined(result), /[0-9a-f]{8}/)
  } finally {
    fixture.cleanup()
  }
})

test('sync is idempotent across two runs', () => {
  const fixture = makeFixture()
  try {
    assert.equal(runSync(fixture).status, 0)
    const first = treeHash(fixture.targetDir)
    const second = runSync(fixture)
    assert.equal(second.status, 0, combined(second))
    assert.equal(treeHash(fixture.targetDir), first)
  } finally {
    fixture.cleanup()
  }
})

test('missing source file throws and names the file', () => {
  const fixture = makeFixture()
  try {
    rmSync(join(fixture.sourceDir, 'hub.js'))
    const result = runSync(fixture)
    assert.equal(result.status, 1)
    assert.match(combined(result), /hub\.js/)
  } finally {
    fixture.cleanup()
  }
})

test('--check is clean after sync and writes nothing', () => {
  const fixture = makeFixture()
  try {
    assert.equal(runSync(fixture).status, 0)
    const before = treeHash(fixture.targetDir)
    const check = runSync(fixture, ['--check'])
    assert.equal(check.status, 0, combined(check))
    assert.match(combined(check), /check: clean/)
    assert.equal(treeHash(fixture.targetDir), before)
  } finally {
    fixture.cleanup()
  }
})

test('--check reports drift on a dirty target', () => {
  const fixture = makeFixture()
  try {
    assert.equal(runSync(fixture).status, 0)
    appendFileSync(join(fixture.targetDir, 'index.js'), '// dirty\n')
    const before = treeHash(fixture.targetDir)
    const check = runSync(fixture, ['--check'])
    assert.equal(check.status, 1)
    assert.match(combined(check), /DIFF/)
    assert.match(combined(check), /index\.js/)
    assert.equal(treeHash(fixture.targetDir), before, '--check must not rewrite the target')
  } finally {
    fixture.cleanup()
  }
})

test('--check reports a missing target file', () => {
  const fixture = makeFixture()
  try {
    assert.equal(runSync(fixture).status, 0)
    rmSync(join(fixture.targetDir, 'README.md'))
    const check = runSync(fixture, ['--check'])
    assert.equal(check.status, 1)
    assert.match(combined(check), /README\.md/)
    assert.match(combined(check), /missing/)
  } finally {
    fixture.cleanup()
  }
})

test('--check does not create a missing target directory', () => {
  const fixture = makeFixture()
  try {
    const check = runSync(fixture, ['--check'])
    assert.equal(check.status, 1)
    assert.equal(existsSync(fixture.targetDir), false, '--check must be read-only')
  } finally {
    fixture.cleanup()
  }
})

test('sync propagates a version change from source package.json', () => {
  const fixture = makeFixture()
  try {
    assert.equal(runSync(fixture).status, 0)
    const changed = { ...SOURCE_PACKAGE, version: '9.9.10' }
    writeFileSync(join(fixture.sourceDir, 'package.json'), `${JSON.stringify(changed, null, 2)}\n`)
    assert.equal(runSync(fixture).status, 0)
    const pkg = JSON.parse(readFileSync(join(fixture.targetDir, 'package.json'), 'utf8'))
    assert.equal(pkg.version, '9.9.10')
  } finally {
    fixture.cleanup()
  }
})

test('sync rewrites a legacy local registration id to collab-pair', () => {
  const fixture = makeFixture()
  try {
    const legacyId = ['@local', 'collab-pair'].join('/')
    writeFileSync(join(fixture.sourceDir, 'client.js'), `const definition = { id: '${legacyId}' }\nexport default definition\n`)
    writeFileSync(join(fixture.sourceDir, 'cordis.patch.yml'), `- id: collab-pair\n  name: '${legacyId}'\n`)
    const result = runSync(fixture)
    assert.equal(result.status, 0, combined(result))
    const client = readFileSync(join(fixture.targetDir, 'client.js'), 'utf8')
    assert.match(client, /id: 'collab-pair'/)
    assert.ok(!client.includes(legacyId), 'legacy id must not survive in client.js')
    const patch = readFileSync(join(fixture.targetDir, 'cordis.patch.yml'), 'utf8')
    assert.match(patch, /name: 'collab-pair'/)
    assert.ok(!patch.includes(legacyId), 'legacy id must not survive in cordis.patch.yml')
  } finally {
    fixture.cleanup()
  }
})
})
