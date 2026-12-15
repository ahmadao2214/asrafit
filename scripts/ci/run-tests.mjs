#!/usr/bin/env node
// Unified entry point for `bun run test`: routes filtered path patterns to
// whichever test runner owns the matching file(s) (`bun test` and/or Jest), and
// runs both runners when invoked with no file filters.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bunTestFiles, discoverJestTests, parseArgs, root, selectFiles } from './run-bun-tests.mjs'

const JEST_VALUE_FLAGS = [
  '--shard',
  '--cacheDirectory',
  '--selectProjects',
  '--testNamePattern',
  '--maxWorkers',
  '--testPathPatterns',
  '--reporters',
]

// When passed with no file patterns, these route exclusively to Jest.
const JEST_EXCLUSIVE_FLAGS = new Set([
  '--shard',
  '--clearCache',
  '--listTests',
  '--selectProjects',
  '--watch',
  '--watchAll',
  '-u',
  '--updateSnapshot',
])

// Jest-specific flags stripped before invoking `bun test`, without dropping Bun-owned matches.
const JEST_STRIP_FROM_BUN_FLAGS = new Set([
  ...JEST_EXCLUSIVE_FLAGS,
  '--detectOpenHandles',
  '--runInBand',
  '--cacheDirectory',
  '--maxWorkers',
  '--reporters',
  '--ci',
])

function flagName(arg) {
  const eq = arg.indexOf('=')
  return eq === -1 ? arg : arg.slice(0, eq)
}

function hasFlag(flags, set) {
  return flags.some((flag) => set.has(flagName(flag)))
}

// Convert shared flags into Bun-safe args (strip Jest-specific flags).
function toBunFlags(flags) {
  const out = []
  for (let i = 0; i < flags.length; i++) {
    const arg = flags[i]
    const name = flagName(arg)
    if (name === '--testNamePattern') {
      out.push(arg.replace('--testNamePattern', '--test-name-pattern'))
      continue
    }
    if (JEST_STRIP_FROM_BUN_FLAGS.has(name)) {
      if (!arg.includes('=') && JEST_VALUE_FLAGS.includes(name) && i + 1 < flags.length) i++
      continue
    }
    out.push(arg)
  }
  return out
}

// Filters and translates flags before invoking Jest.
function toJestFlags(flags) {
  const out = []
  for (let i = 0; i < flags.length; i++) {
    const arg = flags[i]
    const name = flagName(arg)
    if (name === '--test-name-pattern') {
      out.push(arg.replace('--test-name-pattern', '--testNamePattern'))
      continue
    }
    if (name === '--rerun-each' || name === '--max-concurrency' || name === '--timeout') {
      if (!arg.includes('=') && i + 1 < flags.length) i++
      continue
    }
    out.push(arg)
  }
  return out
}

/** Plan which test runner invocations are needed for the given CLI arguments. */
export function planTestRun({
  argv = [],
  bunFiles = bunTestFiles(),
  jestFiles = discoverJestTests(),
} = {}) {
  const { flags, patterns } = parseArgs(argv, { extraValueFlags: JEST_VALUE_FLAGS })

  if (patterns.length === 0) {
    if (hasFlag(flags, JEST_EXCLUSIVE_FLAGS)) {
      return { error: null, runs: [{ runner: 'jest', args: flags }] }
    }
    return {
      error: null,
      runs: [
        { runner: 'bun', args: ['test', ...toBunFlags(flags), ...bunFiles.map((f) => `./${f}`)] },
        { runner: 'jest', args: toJestFlags(flags) },
      ],
    }
  }

  const selectProjects = flags.some((flag) => flagName(flag) === '--selectProjects')
  const bunMatches = selectProjects ? [] : selectFiles(bunFiles, patterns)
  const jestMatches = selectFiles(jestFiles, patterns)

  if (bunMatches.length === 0 && jestMatches.length === 0) {
    return {
      error: `No test files matched: ${patterns.join(', ')}`,
      runs: [],
    }
  }

  const runs = []
  if (bunMatches.length > 0) {
    runs.push({
      runner: 'bun',
      args: ['test', ...toBunFlags(flags), ...bunMatches.map((f) => `./${f}`)],
    })
  }
  if (jestMatches.length > 0) {
    runs.push({
      runner: 'jest',
      args: [...toJestFlags(flags), '--runTestsByPath', ...jestMatches],
    })
  }
  return { error: null, runs }
}

function main() {
  const plan = planTestRun({ argv: process.argv.slice(2) })
  if (plan.error) {
    console.error(`[test] ${plan.error}`)
    return 1
  }
  const jestBin = path.join(root, 'node_modules/.bin/jest')
  for (const step of plan.runs) {
    const cmd = step.runner === 'bun' ? 'bun' : jestBin
    const result = spawnSync(cmd, step.args, { cwd: root, stdio: 'inherit' })
    if (result.error) {
      console.error(`[test] failed to start ${step.runner}: ${result.error.message}`)
      return 1
    }
    if ((result.status ?? 1) !== 0) return result.status ?? 1
  }
  return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main())
}
