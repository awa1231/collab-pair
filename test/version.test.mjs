// check-version.mjs tests: construct consistent and inconsistent trees in a
// temporary directory and assert the real CLI exit code.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const CHECK_VERSION_PATH = fileURLToPath(new URL('../scripts/check-version.mjs', import.meta.url))
const VERSION = '9.9.9'
const PACKAGE_FILES = [
  'index.js',
  'client.js',
  'hub.js',
  'cordis.patch.yml',
  'locale/*.json',
  'icon.svg',
  'README.md',
  'LICENSE',
  'CHANGELOG.md',
]

function makeFixture() {
  const root = mkdtempSync(join(tmpdir(), 'collab-version-'))
  const sourceDir = join(root, 'source')
  const publishDir = join(root, 'publish', 'dsh-collab-pair')
  const githubDir = join(root, 'github', 'dsh-collab-pair')
  const releasesDir = join(root, 'releases')
  for (const directory of [sourceDir, publishDir, githubDir, releasesDir]) mkdirSync(directory, { recursive: true })

  const sourcePackage = {
    name: '@local/collab-pair',
    version: VERSION,
    private: true,
    description: 'fixture',
    homepage: 'https://example.test/x#readme',
    files: [...PACKAGE_FILES],
    engines: { node: '>=20', dsh: '>=0.2.2-rc.1' },
  }
  const publishPackage = {
    name: 'dsh-collab-pair',
    version: VERSION,
    description: 'fixture',
    homepage: 'https://example.test/x#readme',
    files: [...PACKAGE_FILES],
    engines: { node: '>=20', dsh: '>=0.2.2-rc.1' },
    publishConfig: { access: 'public' },
  }
  writeFileSync(join(sourceDir, 'package.json'), `${JSON.stringify(sourcePackage, null, 2)}\n`)
  writeFileSync(join(sourceDir, 'index.js'), `const ENGINE = 'collab-pair/${VERSION}'\n`)
  writeFileSync(join(sourceDir, 'CHANGELOG.md'), `# Changelog\n\n## ${VERSION}\n\n- fixture\n`)
  writeFileSync(join(publishDir, 'package.json'), `${JSON.stringify(publishPackage, null, 2)}\n`)
  writeFileSync(join(githubDir, 'package.json'), `${JSON.stringify(publishPackage, null, 2)}\n`)

  return {
    root,
    sourceDir,
    publishDir,
    githubDir,
    releasesDir,
    cleanup: () => rmSync(root, { recursive: true, force: true }),
    editSourcePackage(mutate) {
      const pkg = JSON.parse(readFileSync(join(sourceDir, 'package.json'), 'utf8'))
      mutate(pkg)
      writeFileSync(join(sourceDir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`)
    },
    editPublishPackage(mutate) {
      const pkg = JSON.parse(readFileSync(join(publishDir, 'package.json'), 'utf8'))
      mutate(pkg)
      writeFileSync(join(publishDir, 'package.json'), `${JSON.stringify(pkg, null, 2)}\n`)
    },
  }
}

function run(fixture) {
  return spawnSync(process.execPath, [CHECK_VERSION_PATH], {
    cwd: fixture.root,
    env: {
      ...process.env,
      COLLAB_VERSION_SOURCE: fixture.sourceDir,
      COLLAB_VERSION_PUBLISH: fixture.publishDir,
      COLLAB_VERSION_GITHUB: fixture.githubDir,
      COLLAB_VERSION_RELEASES: fixture.releasesDir,
    },
    encoding: 'utf8',
  })
}

function combined(result) {
  return `${result.stdout ?? ''}${result.stderr ?? ''}`
}

test('consistent trees exit 0 and print the four-line comparison', () => {
  const fixture = makeFixture()
  try {
    const result = run(fixture)
    assert.equal(result.status, 0, combined(result))
    assert.match(combined(result), /A source/)
    assert.match(combined(result), /B publish/)
    assert.match(combined(result), /C github/)
    assert.match(combined(result), new RegExp(`ENGINE\\s+collab-pair/${VERSION}`))
    assert.match(combined(result), /OK version/)
  } finally {
    fixture.cleanup()
  }
})

test('a package version mismatch exits 1', () => {
  const fixture = makeFixture()
  try {
    fixture.editPublishPackage((pkg) => { pkg.version = '9.9.8' })
    const result = run(fixture)
    assert.equal(result.status, 1)
    assert.match(combined(result), /FAIL version check/)
    assert.match(combined(result), /9\.9\.8/)
  } finally {
    fixture.cleanup()
  }
})

test('an ENGINE mismatch exits 1', () => {
  const fixture = makeFixture()
  try {
    writeFileSync(join(fixture.sourceDir, 'index.js'), "const ENGINE = 'collab-pair/9.9.8'\n")
    const result = run(fixture)
    assert.equal(result.status, 1)
    assert.match(combined(result), /ENGINE 9\.9\.8/)
  } finally {
    fixture.cleanup()
  }
})

test('a CHANGELOG release heading mismatch exits 1', () => {
  const fixture = makeFixture()
  try {
    writeFileSync(join(fixture.sourceDir, 'CHANGELOG.md'), '# Changelog\n\n## 9.9.8\n\n- stale\n')
    const result = run(fixture)
    assert.equal(result.status, 1)
    assert.match(combined(result), /CHANGELOG first released heading 9\.9\.8/)
  } finally {
    fixture.cleanup()
  }
})

test('an unreleased 进行中 heading is printed but skipped', () => {
  const fixture = makeFixture()
  try {
    writeFileSync(join(fixture.sourceDir, 'CHANGELOG.md'), `# Changelog\n\n## 9.9.10（进行中）\n\n- wip\n\n## ${VERSION}\n\n- fixture\n`)
    const result = run(fixture)
    assert.equal(result.status, 0, combined(result))
    assert.match(combined(result), /9\.9\.10（进行中）.*unreleased, skipped/)
  } finally {
    fixture.cleanup()
  }
})

test('a published package with scripts.prepack exits 1', () => {
  const fixture = makeFixture()
  try {
    fixture.editPublishPackage((pkg) => { pkg.scripts = { prepack: 'node ../sync.mjs' } })
    const result = run(fixture)
    assert.equal(result.status, 1)
    assert.match(combined(result), /scripts\.prepack/)
  } finally {
    fixture.cleanup()
  }
})

test('single-tree repo layout (source == publish == github) exits 0', () => {
  const fixture = makeFixture()
  try {
    const repo = join(fixture.root, 'repo')
    mkdirSync(repo, { recursive: true })
    const publishPackage = JSON.parse(readFileSync(join(fixture.publishDir, 'package.json'), 'utf8'))
    writeFileSync(join(repo, 'package.json'), `${JSON.stringify(publishPackage, null, 2)}\n`)
    writeFileSync(join(repo, 'index.js'), `const ENGINE = 'collab-pair/${VERSION}'\n`)
    writeFileSync(join(repo, 'CHANGELOG.md'), `# Changelog\n\n## ${VERSION}\n\n- fixture\n`)
    const result = spawnSync(process.execPath, [CHECK_VERSION_PATH], {
      cwd: repo,
      env: {
        ...process.env,
        COLLAB_VERSION_SOURCE: repo,
        COLLAB_VERSION_PUBLISH: repo,
        COLLAB_VERSION_GITHUB: repo,
        COLLAB_VERSION_RELEASES: join(repo, 'dist', 'releases'),
      },
      encoding: 'utf8',
    })
    assert.equal(result.status, 0, combined(result))
    assert.match(combined(result), /A source\s+dsh-collab-pair/)
  } finally {
    fixture.cleanup()
  }
})

test('auto-detects a clean single-tree checkout with no sibling publish tree', () => {
  const fixture = makeFixture()
  try {
    // Simulate a GitHub runner checkout: only the repo exists, no A/B/C siblings.
    const repo = join(fixture.root, 'clean-repo')
    mkdirSync(join(repo, 'scripts'), { recursive: true })
    copyFileSync(CHECK_VERSION_PATH, join(repo, 'scripts', 'check-version.mjs'))
    const publishPackage = JSON.parse(readFileSync(join(fixture.publishDir, 'package.json'), 'utf8'))
    writeFileSync(join(repo, 'package.json'), `${JSON.stringify(publishPackage, null, 2)}\n`)
    writeFileSync(join(repo, 'index.js'), `const ENGINE = 'collab-pair/${VERSION}'\n`)
    writeFileSync(join(repo, 'CHANGELOG.md'), `# Changelog\n\n## ${VERSION}\n\n- fixture\n`)
    const env = { ...process.env }
    for (const key of ['COLLAB_VERSION_SOURCE', 'COLLAB_VERSION_PUBLISH', 'COLLAB_VERSION_GITHUB', 'COLLAB_VERSION_RELEASES']) delete env[key]
    const result = spawnSync(process.execPath, [join(repo, 'scripts', 'check-version.mjs')], {
      cwd: repo,
      env,
      encoding: 'utf8',
    })
    assert.equal(result.status, 0, combined(result))
    assert.match(combined(result), /A source\s+dsh-collab-pair/)
    assert.match(combined(result), /B publish\s+dsh-collab-pair/)
    assert.match(combined(result), /C github\s+dsh-collab-pair/)
  } finally {
    fixture.cleanup()
  }
})

test('archived tgz must match the checked version', () => {
  const fixture = makeFixture()
  try {
    writeFileSync(join(fixture.releasesDir, 'dsh-collab-pair-9.9.8.tgz'), '')
    const mismatch = run(fixture)
    assert.equal(mismatch.status, 1)
    assert.match(combined(mismatch), /has no dsh-collab-pair-9\.9\.9\.tgz/)
    assert.match(combined(mismatch), /9\.9\.8\.tgz/)

    rmSync(join(fixture.releasesDir, 'dsh-collab-pair-9.9.8.tgz'))
    writeFileSync(join(fixture.releasesDir, `dsh-collab-pair-${VERSION}.tgz`), '')
    const match = run(fixture)
    assert.equal(match.status, 0, combined(match))
    assert.match(combined(match), new RegExp(`dsh-collab-pair-${VERSION.replaceAll('.', '\\.')}\\.tgz`))
  } finally {
    fixture.cleanup()
  }
})
