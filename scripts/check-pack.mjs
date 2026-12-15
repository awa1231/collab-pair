#!/usr/bin/env node
// Inspect what `npm pack --dry-run --json` would publish and assert the
// manifest. This never creates a tarball and never talks to the registry.
//
// Accept 14 entries = 13 content files + package.json.
// viewer.html is the shared-conversation viewer; skills/collab-pair/SKILL.md is
// the bundled Agent skill and skills/install-skill.mjs its installer; keep
// icon.svg and CHANGELOG.md.
//
// Usage: node scripts/check-pack.mjs
// Env:   COLLAB_PACK_DIR=/path/to/package (defaults to publish/, then source/)

import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const sourceDir = join(here, '..')
const candidates = [
  process.env.COLLAB_PACK_DIR,
  join(sourceDir, '..', 'publish', 'collab-pair'),
  sourceDir,
].filter((candidate) => typeof candidate === 'string' && candidate !== '')
const packDir = candidates.find((candidate) => existsSync(join(candidate, 'package.json')))

if (packDir === undefined) {
  console.error('check-pack: no package.json found in candidates:')
  for (const candidate of candidates) console.error(` - ${candidate}`)
  process.exit(1)
}

let stdout
try {
  stdout = execSync('npm pack --dry-run --json --ignore-scripts', {
    cwd: packDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
  })
} catch (error) {
  console.error(`check-pack: npm pack failed in ${packDir}`)
  if (error.stdout) console.error(String(error.stdout))
  if (error.stderr) console.error(String(error.stderr))
  process.exit(1)
}

const text = stdout ?? ''
const start = text.indexOf('[')
const end = text.lastIndexOf(']')
if (start < 0 || end < start) {
  console.error('check-pack: npm pack --json did not return a JSON array')
  console.error(text)
  process.exit(1)
}

let report
try {
  report = JSON.parse(text.slice(start, end + 1))
} catch (error) {
  console.error(`check-pack: cannot parse npm pack JSON: ${String(error)}`)
  console.error(text)
  process.exit(1)
}

const entry = Array.isArray(report) ? report[0] : undefined
const files = Array.isArray(entry?.files) ? entry.files.map((file) => String(file.path)) : []
const content = files.filter((file) => file !== 'package.json')
const pkg = JSON.parse(readFileSync(join(packDir, 'package.json'), 'utf8'))
const problems = []

const CONTENT_EXPECTED = 13
const TOTAL_EXPECTED = CONTENT_EXPECTED + 1 // package.json
const EXPECTED_CONTENT = [
  'CHANGELOG.md',
  'LICENSE',
  'README.md',
  'client.js',
  'cordis.patch.yml',
  'hub.js',
  'icon.svg',
  'index.js',
  'locale/en.json',
  'locale/zh.json',
  'skills/collab-pair/SKILL.md',
  'skills/install-skill.mjs',
  'viewer.html',
].sort()

if (files.length !== TOTAL_EXPECTED) {
  problems.push(`expected ${TOTAL_EXPECTED} entries (${CONTENT_EXPECTED} content + package.json), got ${files.length}`)
}
if (!files.includes('package.json')) {
  problems.push('missing package.json entry (npm always packs the manifest)')
}
if (content.length !== CONTENT_EXPECTED) {
  problems.push(`expected ${CONTENT_EXPECTED} content files, got ${content.length}`)
}
const actualContent = [...content].sort()
if (JSON.stringify(actualContent) !== JSON.stringify(EXPECTED_CONTENT)) {
  problems.push(`content file set mismatch; expected ${JSON.stringify(EXPECTED_CONTENT)}, got ${JSON.stringify(actualContent)}`)
}
for (const required of ['hub.js', 'LICENSE', 'CHANGELOG.md', 'viewer.html', 'skills/collab-pair/SKILL.md', 'skills/install-skill.mjs']) {
  if (!content.includes(required)) problems.push(`missing required file: ${required}`)
}
if (files.some((file) => file.endsWith('.tgz'))) {
  problems.push('tarball files must never be packed into the package')
}
// Source and published packages now share the name `collab-pair`, so the
// directory name no longer tells them apart: anything outside the source tree
// is the publish package, and a clean single-tree checkout (no `private`)
// plays that role too.
const publishPackage = resolve(packDir) !== resolve(sourceDir) || pkg.private !== true
if (publishPackage) {
  if (pkg.name !== 'collab-pair') problems.push(`publish package name must be collab-pair (got ${String(pkg.name)})`)
  if (pkg.private === true) problems.push('publish package.json must not be private')
  if (pkg.scripts?.prepack !== undefined) problems.push('publish package.json must not contain scripts.prepack')
} else {
  console.log(`check-pack: inspecting source package at ${packDir} (publish package not found)`)
}

if (problems.length > 0) {
  console.error(`check-pack: FAIL (${problems.length} problem(s)) in ${packDir}`)
  for (const problem of problems) console.error(` - ${problem}`)
  console.error('actual entries:')
  for (const file of files) console.error(`   ${file}`)
  process.exit(1)
}

console.log(`check-pack: OK ${files.length} entries = ${content.length} content files + package.json`)
console.log('check-pack: entries:')
for (const file of files) console.log(`  ${file}`)
console.log('check-pack: required files present (hub.js, LICENSE, CHANGELOG.md, viewer.html, skills/collab-pair/SKILL.md, skills/install-skill.mjs); no *.tgz')
