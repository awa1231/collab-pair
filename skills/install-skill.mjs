#!/usr/bin/env node
// Install the bundled collab-pair Agent skill (SKILL.md) into a skills root.
// Zero dependencies; only Node.js built-ins are used. This script ships inside
// the skills/ directory next to collab-pair/ so it works from the source tree
// and from an installed npm package.
//
// Usage:
//   node skills/install-skill.mjs --target claude,codex
//   node skills/install-skill.mjs --project [--target claude|codex]
//   node skills/install-skill.mjs --dest <skills-root> [--force]
//   flags: --target <claude,codex>  --project  --dest <dir>  --force  --help
//
// Targets:
//   claude -> ~/.claude/skills/collab-pair  (or .claude/skills with --project)
//   codex  -> ~/.codex/skills/collab-pair   (or .codex/skills with --project)
// --dest points at a skills root directly: <dest>/collab-pair is installed.
// Without --force an existing collab-pair directory is skipped, never merged.

import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SOURCE_DIR = join(HERE, 'collab-pair')
const SKILL_NAME = 'collab-pair'
const VALID_TARGETS = new Map([
  ['claude', '.claude/skills'],
  ['codex', '.codex/skills'],
])

const USAGE = `Usage: node skills/install-skill.mjs [options]

Install the bundled collab-pair skill into:
  --target claude,codex   ~/.claude/skills/collab-pair and ~/.codex/skills/collab-pair
                          (default targets: claude,codex)
  --project               install into <cwd>/.claude/skills/collab-pair and
                          <cwd>/.codex/skills/collab-pair, honoring --target
  --dest <dir>            install into <dir>/collab-pair directly (--target is
                          still validated but --dest selects the only root)
  --force                 overwrite an existing collab-pair directory
  --help                  show this help

Without --force, an existing destination is skipped and reported as "skipped".
Exit code is 1 for invalid targets, invalid flags, or copy errors.`

function fail(message) {
  console.error(`install-skill: ${message}`)
  process.exitCode = 1
  return false
}

function parseArgs(argv) {
  const options = {
    targets: [],
    targetSpecified: false,
    project: false,
    dest: undefined,
    force: false,
    help: false,
  }
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    const equals = argument.startsWith('--') ? argument.indexOf('=') : -1
    const flag = equals >= 0 ? argument.slice(0, equals) : argument
    const inlineValue = equals >= 0 ? argument.slice(equals + 1) : undefined
    const takeValue = () => {
      if (inlineValue !== undefined) return inlineValue
      index += 1
      return index < argv.length ? argv[index] : undefined
    }
    if (flag === '--target') {
      const value = takeValue()
      if (value === undefined || value.trim() === '') return { error: '--target needs a comma-separated value (claude,codex)' }
      for (const name of value.split(',')) {
        const target = name.trim().toLowerCase()
        if (target !== '') options.targets.push(target)
      }
      options.targetSpecified = true
    } else if (flag === '--project') {
      if (inlineValue !== undefined) return { error: '--project does not take a value' }
      options.project = true
    } else if (flag === '--dest') {
      const value = takeValue()
      if (value === undefined || value.trim() === '') return { error: '--dest needs a directory' }
      options.dest = value
    } else if (flag === '--force') {
      if (inlineValue !== undefined) return { error: '--force does not take a value' }
      options.force = true
    } else if (flag === '--help' || flag === '-h') {
      options.help = true
    } else {
      return { error: `unknown option: ${argument}` }
    }
  }
  if (options.project && options.dest !== undefined) {
    return { error: '--project and --dest cannot be used together' }
  }
  return { options }
}

function resolveTargets(options) {
  const names = options.targets.length > 0 ? [...new Set(options.targets)] : [...VALID_TARGETS.keys()]
  const unknown = names.filter((name) => !VALID_TARGETS.has(name))
  if (unknown.length > 0) {
    return { error: `unknown target: ${unknown.join(', ')} (expected: ${[...VALID_TARGETS.keys()].join(', ')})` }
  }
  return { names }
}

function rootsFor(options, names) {
  if (options.dest !== undefined) {
    return [{ target: 'dest', root: resolve(options.dest) }]
  }
  const base = options.project ? process.cwd() : homedir()
  return names.map((target) => ({ target, root: resolve(base, VALID_TARGETS.get(target)) }))
}

function install(roots, force) {
  const results = []
  const sourceSkill = join(SOURCE_DIR, 'SKILL.md')
  if (!existsSync(sourceSkill)) {
    console.error(`install-skill: source skill is missing: ${sourceSkill}`)
    process.exitCode = 1
    return results
  }
  console.log(`install-skill: source ${SOURCE_DIR}`)
  for (const { target, root } of roots) {
    const destination = join(root, SKILL_NAME)
    if (existsSync(destination) && !force) {
      console.log(`install-skill: [${target}] skipped  ${destination} (already exists; use --force to overwrite)`)
      results.push({ target, destination, action: 'skipped' })
      continue
    }
    try {
      if (existsSync(destination)) {
        if (!statSync(destination).isDirectory()) {
          rmSync(destination, { force: true })
        } else {
          rmSync(destination, { recursive: true, force: true })
        }
      }
      mkdirSync(dirname(destination), { recursive: true })
      cpSync(SOURCE_DIR, destination, { recursive: true, force: true })
      console.log(`install-skill: [${target}] installed ${destination}`)
      results.push({ target, destination, action: 'installed' })
    } catch (error) {
      console.error(`install-skill: [${target}] FAILED    ${destination}: ${error instanceof Error ? error.message : String(error)}`)
      results.push({ target, destination, action: 'failed' })
      process.exitCode = 1
    }
  }
  const installed = results.filter((entry) => entry.action === 'installed').length
  const skipped = results.filter((entry) => entry.action === 'skipped').length
  const failed = results.filter((entry) => entry.action === 'failed').length
  console.log(`install-skill: done (${installed} installed, ${skipped} skipped, ${failed} failed)`)
  return results
}

function main(argv) {
  const parsed = parseArgs(argv)
  if (parsed.error !== undefined) {
    fail(parsed.error)
    console.error(USAGE)
    return
  }
  const { options } = parsed
  if (options.help) {
    console.log(USAGE)
    return
  }
  const resolved = resolveTargets(options)
  if (resolved.error !== undefined) {
    fail(resolved.error)
    return
  }
  install(rootsFor(options, resolved.names), options.force)
}

main(process.argv.slice(2))
