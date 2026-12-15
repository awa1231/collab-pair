#!/usr/bin/env node
// Assert that the version is written in exactly one place (the source
// package.json) and that every other copy agrees with it.
//
// Checked:
//   1. A (source) == B (publish package) == C (GitHub repo) package.json version
//   2. index.js ENGINE suffix == that version
//   3. CHANGELOG first released "## x.y.z" heading == that version
//      (a top "## x.y.z（进行中）" section is printed but skipped, because the
//       version is bumped only after the three batches are merged)
//   4. when a collab-pair-<version>.tgz exists, it is the matching one;
//      tgz files must live in publish/dist/releases, not in the package dir
//
// Test hooks:
//   COLLAB_VERSION_SOURCE / COLLAB_VERSION_PUBLISH / COLLAB_VERSION_GITHUB /
//   COLLAB_VERSION_RELEASES
//
// Exit code: 0 all agree, 1 otherwise.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

/** Walk up from scripts/ until the four-tree workspace root is found. */
function findWorkspace(start) {
  let directory = start
  for (let depth = 0; depth < 6; depth += 1) {
    if (existsSync(join(directory, 'collab-pair', 'package.json'))
      && existsSync(join(directory, 'publish', 'collab-pair', 'package.json'))
      && existsSync(join(directory, 'github', 'collab-pair', 'package.json'))) {
      return directory
    }
    const parent = dirname(directory)
    if (parent === directory) break
    directory = parent
  }
  return undefined
}

const workspace = findWorkspace(here)
const sourceDir = process.env.COLLAB_VERSION_SOURCE
  ?? (workspace === undefined ? join(here, '..') : join(workspace, 'collab-pair'))
let publishDir = process.env.COLLAB_VERSION_PUBLISH
  ?? (workspace === undefined ? undefined : join(workspace, 'publish', 'collab-pair'))
let githubDir = process.env.COLLAB_VERSION_GITHUB
  ?? (workspace === undefined ? undefined : join(workspace, 'github', 'collab-pair'))
let releasesDir = process.env.COLLAB_VERSION_RELEASES
  ?? (workspace === undefined ? undefined : join(workspace, 'publish', 'dist', 'releases'))

// GitHub checkout / clean runner: no sibling A/B/C trees. When the package in
// this single tree is already the published name, treat it as A=B=C so the
// same index.js/CHANGELOG/engine/package checks still run without any
// cross-tree path. This is also covered by test/version.test.mjs.
if (publishDir === undefined || githubDir === undefined || releasesDir === undefined) {
  let sourcePackage
  try {
    sourcePackage = JSON.parse(readFileSync(join(sourceDir, 'package.json'), 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    sourcePackage = undefined
  }
  // A clean published checkout is a single tree without `private: true`. The
  // dev source tree also carries name `collab-pair` but stays private, so it
  // still expects the sibling publish/ and github/ trees.
  if (sourcePackage?.name === 'collab-pair' && sourcePackage?.private !== true) {
    publishDir ??= sourceDir
    githubDir ??= sourceDir
    releasesDir ??= join(sourceDir, 'dist', 'releases')
  } else {
    publishDir ??= join(here, '..', '..', 'publish', 'collab-pair')
    githubDir ??= join(here, '..', '..', 'github', 'collab-pair')
    releasesDir ??= join(here, '..', '..', 'publish', 'dist', 'releases')
  }
}
const singleTree = resolve(sourceDir) === resolve(publishDir) && resolve(publishDir) === resolve(githubDir)

const errors = []

function check(condition, message) {
  if (!condition) errors.push(message)
}

function readJson(directory, label) {
  const file = join(directory, 'package.json')
  if (!existsSync(file)) {
    errors.push(`${label}: missing ${file}`)
    return undefined
  }
  try {
    return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch (error) {
    errors.push(`${label}: invalid JSON in ${file}: ${String(error)}`)
    return undefined
  }
}

const source = readJson(sourceDir, 'A source')
const publish = readJson(publishDir, 'B publish')
const github = readJson(githubDir, 'C github')

const version = source?.version ?? publish?.version ?? github?.version
check(typeof version === 'string' && version !== '', 'no package.json version found')
if (typeof version === 'string' && version !== '') {
  for (const [label, pkg] of [['A source', source], ['B publish', publish], ['C github', github]]) {
    if (pkg !== undefined) check(pkg.version === version, `${label} version ${String(pkg.version)} != ${version}`)
  }
}

if (singleTree) {
  // GitHub checkout: one tree plays the role of source, publish and repo.
  check(source?.name === 'collab-pair', `repo package name must be collab-pair (got ${String(source?.name)})`)
} else {
  check(source?.name === 'collab-pair', `A source name must be collab-pair (got ${String(source?.name)})`)
  check(publish?.name === 'collab-pair', `B publish name must be collab-pair (got ${String(publish?.name)})`)
  check(github?.name === 'collab-pair', `C github name must be collab-pair (got ${String(github?.name)})`)
}

// index.js ENGINE
let engineVersion
const indexPath = join(sourceDir, 'index.js')
if (!existsSync(indexPath)) {
  errors.push(`A source: missing ${indexPath}`)
} else {
  const engine = /ENGINE\s*=\s*'collab-pair\/([^']+)'/.exec(readFileSync(indexPath, 'utf8'))
  if (engine === null) {
    errors.push('A source index.js: ENGINE = \'collab-pair/<version>\' not found')
  } else {
    engineVersion = engine[1]
    check(typeof version !== 'string' || engineVersion === version, `ENGINE ${engineVersion} != package version ${String(version)}`)
  }
}

// CHANGELOG
let topHeading
let releaseHeading
const changelogPath = join(sourceDir, 'CHANGELOG.md')
if (!existsSync(changelogPath)) {
  errors.push(`A source: missing ${changelogPath}`)
} else {
  const headings = [...readFileSync(changelogPath, 'utf8').matchAll(/^##\s+(.+)$/gm)].map((match) => match[1].trim())
  topHeading = headings[0]
  for (const heading of headings) {
    const released = /^v?(\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?)$/.exec(heading)
    if (released !== null) {
      releaseHeading = released[1]
      break
    }
  }
  check(topHeading !== undefined, 'CHANGELOG has no "## " heading')
  check(releaseHeading !== undefined, 'CHANGELOG has no released "## x.y.z" heading')
  if (releaseHeading !== undefined && typeof version === 'string') {
    check(releaseHeading === version, `CHANGELOG first released heading ${releaseHeading} != ${version}`)
  }
}

// Publish metadata that must not drift
const publishFiles = Array.isArray(publish?.files) ? publish.files : []
for (const required of ['hub.js', 'LICENSE', 'CHANGELOG.md']) {
  check(publishFiles.includes(required), `B publish package.json files is missing ${required}`)
}
check(publish?.scripts?.prepack === undefined, 'B publish package.json must not contain scripts.prepack')
check(publish?.private !== true, 'B publish package.json must not be private')
const publishNode = /^>=\s*(\d+)/.exec(String(publish?.engines?.node ?? ''))?.[1]
check(publishNode !== undefined && Number(publishNode) >= 20, 'B publish package.json engines.node must be >=20')

// tgz files must live in the release archive, not in the package directory
let tgzLabel = 'none for this version (skipped)'
if (typeof version === 'string') {
  const name = `collab-pair-${version}.tgz`
  const candidates = [join(publishDir, name), join(releasesDir, name)]
  const found = candidates.find((candidate) => existsSync(candidate))
  if (found !== undefined) {
    tgzLabel = found
  } else if (existsSync(releasesDir)) {
    const archived = readdirSync(releasesDir).filter((entry) => entry.startsWith('collab-pair-') && entry.endsWith('.tgz'))
    if (archived.length > 0) {
      check(false, `tgz archive has no ${name} (found: ${archived.join(', ')})`)
    }
  }
  if (existsSync(publishDir)) {
    const stray = readdirSync(publishDir).filter((entry) => entry.endsWith('.tgz'))
    check(stray.length === 0, `tgz files must not live in the package dir: ${stray.join(', ')}`)
  }
}

// Four-line comparison, always printed so a failure is diagnosable.
const rows = [
  ['A source', source],
  ['B publish', publish],
  ['C github', github],
]
for (const [label, pkg] of rows) {
  console.log(`${label.padEnd(10)} ${String(pkg?.name ?? '(missing)').padEnd(24)} ${String(pkg?.version ?? '(missing)')}`)
}
console.log(`ENGINE     ${engineVersion === undefined ? '(missing)' : `collab-pair/${engineVersion}`}`)
if (topHeading !== undefined) {
  const skipped = releaseHeading !== undefined && topHeading !== releaseHeading ? ' (unreleased, skipped)' : ''
  console.log(`CHANGELOG  ${topHeading}${skipped}`)
}
if (releaseHeading !== undefined) console.log(`CHANGELOG  released: ${releaseHeading}`)
console.log(`tgz        ${tgzLabel}`)

if (errors.length > 0) {
  console.error(`FAIL version check (${errors.length} problem(s))`)
  for (const error of errors) console.error(` - ${error}`)
  process.exitCode = 1
} else {
  console.log(`OK version ${version} is consistent`)
}
